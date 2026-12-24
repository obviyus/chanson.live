/**
 * Runs at home, because YouTube blocks most server addresses. It keeps nothing the server
 * depends on: after any cut it reconnects, and the server says which byte to continue from.
 */
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const { BROADCASTER_URL, PROVIDER_TOKEN } = Bun.env;
if (!BROADCASTER_URL || !PROVIDER_TOKEN) throw new Error("BROADCASTER_URL and PROVIDER_TOKEN are required");
const SERVER = `${new URL(BROADCASTER_URL).origin.replace(/^http/, "ws")}/provider`;
// Always the newest yt-dlp: YouTube changes break old versions.
const YT_DLP = (Bun.env.YT_DLP ?? "uvx --from yt-dlp[default]@latest yt-dlp").split(" ");
// One folder per process: a yt-dlp left behind by a killed downloader may still be writing.
const TEMP = `${tmpdir()}/chanson-provider`;
const DIR = `${TEMP}/${process.pid}`;
rmSync(TEMP, { recursive: true, force: true });

// The first client starts about 4 s sooner but is sometimes refused. Both return the same
// bytes, so an upload can carry on from one attempt to the next.
const CLIENTS = ["visionos", "default"];

interface Info { title: string; uploader: string | null; duration_sec: number | null }

class Download {
  path = "";
  info: Info | null = null;
  finished = false;
  error: string | null = null;
  private proc: ReturnType<typeof this.spawn> | null = null;
  private cancelled = false;

  constructor(readonly id: string) {
    void this.run().catch((error) => { this.error = String(error); }).then(() => { this.finished = true; });
  }

  cancel(): void {
    this.cancelled = true;
    this.proc?.kill();
  }

  private spawn(client: string) {
    return Bun.spawn([
      ...YT_DLP,
      "--format", "bestaudio[acodec=opus][ext=webm]",
      "--match-filter", "live_status=?not_live",
      "--extractor-args", `youtube:player_client=${client}`,
      "--js-runtimes", `bun:${process.execPath}`,
      "--print", "before_dl:%(.{title,uploader,channel,duration})j",
      "--no-simulate", "--no-playlist", "--no-warnings", "--no-part", "--no-mtime",
      "--output", this.path,
      `https://www.youtube.com/watch?v=${this.id}`,
    ], { stdout: "pipe", stderr: "pipe" });
  }

  private async run(): Promise<void> {
    for (const client of CLIENTS) {
      if (this.cancelled) return;
      this.path = `${DIR}/${this.id}.${client}.webm`;
      this.proc = this.spawn(client);
      const [, stderr] = await Promise.all([this.readInfo(this.proc.stdout), new Response(this.proc.stderr).text()]);
      const code = await this.proc.exited;
      const { size } = Bun.file(this.path);
      console.log(`[provider] ${this.id} ${client}: exit ${code}, ${size} bytes`);
      if (code === 0) {
        this.error = size > 0 ? null : "Live streams won't fit on a tape. Try a regular video.";
        return;
      }
      this.error = stderr.trim().split("\n").pop() || `yt-dlp failed (${code})`;
    }
  }

  private async readInfo(stdout: ReadableStream<Uint8Array>): Promise<void> {
    let text = "";
    const decoder = new TextDecoder();
    for await (const chunk of stdout) {
      text += decoder.decode(chunk, { stream: true });
      if (this.info || !text.includes("\n")) continue;
      const { title, uploader, channel, duration } = JSON.parse(text.slice(0, text.indexOf("\n")));
      this.info = { title, uploader: uploader ?? channel ?? null, duration_sec: duration ? Math.round(duration) : null };
    }
  }
}

// Kept until the next song, so a cut never costs a second download.
let download: Download | null = null;

async function upload(socket: WebSocket, id: string, offset: number): Promise<void> {
  if (download?.id !== id || download.error) {
    download?.cancel();
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    download = new Download(id);
  }
  const song = download;
  const open = () => socket.readyState === WebSocket.OPEN;
  let sent = offset;
  let described = false;

  while (open()) {
    if (song.info && !described) {
      described = true;
      socket.send(JSON.stringify({ type: "info", ...song.info }));
    }
    const finished = song.finished; // read before the file, so its last bytes are never missed
    const chunk = await Bun.file(song.path).slice(sent, sent + 16384).bytes().catch(() => new Uint8Array());
    if (!open()) return;
    if (chunk.length > 0) {
      socket.send(chunk);
      sent += chunk.length;
      while (open() && socket.bufferedAmount > 262144) await Bun.sleep(5);
    } else if (finished) {
      socket.send(JSON.stringify(song.error ? { type: "error", message: song.error } : { type: "done", size: sent }));
      return;
    } else await Bun.sleep(20);
  }
}

function connect(attempt = 0): void {
  const socket = new WebSocket(SERVER, { headers: { Authorization: `Bearer ${PROVIDER_TOKEN}` } });
  let seen = Date.now();
  let over = false;

  const retry = (reason: string) => {
    if (over) return;
    over = true;
    clearInterval(watchdog);
    socket.terminate();
    const wait = Math.min(15_000, 250 * 2 ** attempt) * (0.5 + Math.random() / 2);
    console.log(`[provider] ${reason}; reconnecting in ${Math.round(wait)} ms`);
    setTimeout(() => connect(attempt + 1), wait);
  };
  // A pulled cable closes nothing, so silence counts as a cut too. The server pings every 2 s.
  const watchdog = setInterval(() => {
    if (Date.now() - seen > 8000) retry("no word from the server");
  }, 1000);

  socket.onopen = () => console.log("[provider] connected");
  socket.onclose = ({ code }) => retry(`connection closed (${code})`);
  socket.onerror = () => retry("connection failed");
  socket.onmessage = ({ data }) => {
    seen = Date.now();
    attempt = 0;
    const message = JSON.parse(data as string) as { type: "ping" } | { type: "need"; id: string; offset: number };
    if (message.type === "ping") socket.send('{"type":"pong"}');
    else void upload(socket, message.id, message.offset);
  };
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    download?.cancel();
    process.exit(0);
  });
}
connect();
