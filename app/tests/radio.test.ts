import { afterAll, beforeAll, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { connect, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OpusFile } from "../server/webm";
import type { State } from "../state";

// The real server and the real downloader, with a stand-in for yt-dlp.

const TOKEN = "test-token";
const dir = mkdtempSync(join(tmpdir(), "chanson-test-"));
const port = 20000 + Math.floor(Math.random() * 20000);
const base = `http://127.0.0.1:${port}`;
const processes: Bun.Subprocess[] = [];
let server: Bun.Subprocess;
let downloader: Bun.Subprocess;

/** A WebM file of 20 ms Opus packets, each carrying its own number. */
function webm(packets: number): Uint8Array<ArrayBuffer> {
  const parts = [Buffer.from("1a45dfa380", "hex"), Buffer.from("1853806701ffffffffffffff", "hex"), Buffer.from("1f43b67501ffffffffffffff", "hex")];
  for (let i = 0; i < packets; i++) {
    const packet = Buffer.alloc(300);
    packet[0] = 0xfc;
    packet.writeUInt32BE(i, 1);
    const size = packet.length + 4;
    parts.push(Buffer.from([0xa3, 0x40 | (size >> 8), size & 0xff, 0x81, 0, 0, 0x80]), packet);
  }
  return new Uint8Array(Buffer.concat(parts));
}

const song = webm(3000); // 60 s, about 900 KB
const id = (name: string) => name.padEnd(11, "_");
const watch = (name: string) => `https://www.youtube.com/watch?v=${id(name)}`;

function startServer(): Bun.Subprocess {
  const proc = Bun.spawn([process.execPath, "app/server/index.ts"], {
    env: { ...process.env, NODE_ENV: "test", PORT: String(port), DATA_DIR: join(dir, "data"), DOWNLOAD_DIR: join(dir, "downloads"), PROVIDER_TOKEN: TOKEN, ADMIN_TOKEN: "" },
    stdout: "ignore", stderr: "inherit",
  });
  processes.push(proc);
  return proc;
}

function startDownloader(url = base): Bun.Subprocess {
  const proc = Bun.spawn([process.execPath, "app/provider/index.ts"], {
    env: { ...process.env, TMPDIR: join(dir, "home"), BROADCASTER_URL: url, PROVIDER_TOKEN: TOKEN, YT_DLP: join(dir, "yt-dlp") },
    stdout: "ignore", stderr: "inherit",
  });
  processes.push(proc);
  return proc;
}

async function until(what: string, check: () => unknown, ms = 15_000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await Promise.resolve().then(check).catch(() => false))) {
    if (Date.now() > end) throw new Error(`Timed out waiting for: ${what}`);
    await Bun.sleep(25);
  }
}

const state = async () => (await fetch(`${base}/api/state`)).json() as Promise<State>;
const playing = async () => (await state()).track?.source_id ?? null;
const ready = async (value: boolean) => (await state()).ready === value;
const request = (name: string) => fetch(`${base}/api/queue`, { method: "POST", body: JSON.stringify({ url: watch(name) }) });
const asAdmin = (path: string, method = "GET", body?: unknown) =>
  fetch(`${base}/api/admin${path}`, { method, headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(body) });
const skip = () => asAdmin("/skip", "POST");
const saved = (name: string) => Bun.file(join(dir, "downloads", `${id(name)}.webm`));

const waiting = async (): Promise<string[]> => (await state()).queue.map((song) => song.source_id);
/** Playing because it was requested: the shuffled rotation may pick the same song. */
const started = async (name: string) => (await playing()) === id(name) && !(await waiting()).includes(id(name));
const isIntact = async (name: string) => Buffer.from(await saved(name).arrayBuffer()).equals(song);

beforeAll(async () => {
  for (const name of ["data", "downloads", "home"]) mkdirSync(join(dir, name));
  writeFileSync(join(dir, "song.webm"), song);
  writeFileSync(join(dir, "yt-dlp"), `#!${process.execPath}
const args = process.argv.slice(2);
const video = args.at(-1), first = args.join(" ").includes("visionos");
const fail = (message) => { console.error(message); process.exit(1); };
if (video.includes("gone")) fail("ERROR: Video unavailable");
if (video.includes("live")) process.exit(0);
console.log(JSON.stringify({ title: "Song " + video.slice(-11), channel: "Channel", duration: 60.4 }));
const { appendFileSync, readFileSync } = require("node:fs");
const song = readFileSync(${JSON.stringify(join(dir, "song.webm"))}), out = args[args.indexOf("--output") + 1];
for (let i = 0; i < song.length; i += 60000) {
  if (video.includes("refused") && first && i > 200000) fail("HTTP Error 403");
  appendFileSync(out, song.subarray(i, i + 60000));
  await Bun.sleep(video.includes("slow") ? 200 : 5);
}
`);
  chmodSync(join(dir, "yt-dlp"), 0o755);

  // A database and cache left by the previous version, which stored MP3 paths.
  const old = new Database(join(dir, "data/chanson.sqlite"), { create: true });
  old.exec(`CREATE TABLE tracks (id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, source_id TEXT NOT NULL, source_url TEXT NOT NULL,
    title TEXT NOT NULL, uploader TEXT, duration_sec INTEGER, file_path TEXT, create_time DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(source, source_id));
    INSERT INTO tracks (source, source_id, source_url, title, file_path) VALUES ('youtube', '${id("oldmp3")}', 'x', 'Old MP3', 'downloads/${id("oldmp3")}.mp3');
    INSERT INTO tracks (source, source_id, source_url, title, file_path) VALUES ('youtube', '${id("filler")}', 'x', 'Filler', 'downloads/${id("filler")}.mp3');`);
  old.close();
  writeFileSync(join(dir, "downloads", `${id("oldmp3")}.mp3`), "mp3");
  writeFileSync(join(dir, "downloads", `${id("filler")}.webm`), webm(100_000));

  server = startServer();
  await until("server", async () => (await fetch(`${base}/health`)).ok);
});

afterAll(() => {
  for (const proc of processes) proc.kill("SIGKILL");
  rmSync(dir, { recursive: true });
});

test("a file that is still being written gives every packet once, in order", () => {
  const path = join(dir, "growing.webm");
  writeFileSync(path, "");
  const file = new OpusFile(path);
  const numbers: number[] = [];
  const data = webm(500);
  for (let i = 0; i < data.length; i += 977) {
    appendFileSync(path, data.subarray(i, i + 977));
    for (let p = file.next(); p; p = file.next()) numbers.push(Buffer.from(p).readUInt32BE(1));
  }
  file.close();
  expect(numbers).toEqual(Array.from({ length: 500 }, (_, i) => i));
});

test("cached songs play when nothing is requested, and old MP3s are ignored", async () => {
  await until("filler", async () => (await playing()) === id("filler"));
});

test("new songs are refused while the downloader is away, cached ones are not", async () => {
  expect(await (await request("first")).json()).toEqual({ error: "Can't fetch new songs right now. Request one played before, or try again later." });
  expect((await request("filler")).ok).toBe(true);
  await until("queue drained", async () => (await waiting()).length === 0);
  await skip();
});

test("a downloader with the wrong password is turned away", async () => {
  expect((await fetch(`${base}/provider`, { headers: { Authorization: "Bearer wrong" } })).status).toBe(401);
});

test("a request interrupts filler and plays before its download ends", async () => {
  downloader = startDownloader();
  await until("downloader", () => ready(true));
  await request("slow1");
  await until("song", () => started("slow1"));
  expect(await saved("slow1").exists()).toBe(false);
  expect((await state()).track).toMatchObject({ title: `Song ${id("slow1")}`, uploader: "Channel", duration_sec: 60 });
  await until("file", () => saved("slow1").exists());
  expect(await isIntact("slow1")).toBe(true);
  await skip();
});

test("a refused first attempt carries on with the second without damage", async () => {
  await request("refused");
  await until("file", () => saved("refused").exists());
  expect(await isIntact("refused")).toBe(true);
  await until("song", () => started("refused"));
  await skip();
});

test("songs that cannot be downloaded leave the queue with a reason", async () => {
  const errors: unknown[] = [];
  const ws = new WebSocket(`${base.replace("http", "ws")}/ws`);
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data as string);
    if (message.failed) errors.push([message.failed.id, message.failed.reason]);
  };
  await until("listener", () => ws.readyState === WebSocket.OPEN);
  await request("gone");
  await request("live");
  await until("both errors", () => errors.length === 2);
  expect(errors).toEqual([[id("gone"), "Video unavailable"], [id("live"), "Live streams won't fit on a tape. Try a regular video."]]);
  expect(await waiting()).toEqual([]);
  ws.close();
});

test("a visitor gets the station and an audio offer at once, and counts as a listener only while playing", async () => {
  const seen: Record<string, unknown> = {};
  const ws = new WebSocket(`${base.replace("http", "ws")}/ws`);
  ws.onmessage = ({ data }) => Object.assign(seen, JSON.parse(data as string));
  await until("offer", () => seen.offer);
  expect(seen).toMatchObject({ listeners: 0, queue: [], ready: true });
  expect(seen.offer).toContain("opus/48000/2");
  ws.send('{"play":true}');
  await until("counted", () => seen.listeners === 1);
  ws.send('{"play":false}');
  await until("not counted", () => seen.listeners === 0);
  ws.send('{"play":true}');
  await until("counted again", () => seen.listeners === 1);
  ws.close();
  await until("gone", async () => (await state()).listeners === 0);
});

test("the page carries the current song, safely", async () => {
  const html = await (await fetch(base)).text();
  const json = html.match(/id="state">(.*?)<\/script>/)![1]!;
  expect(Object.keys(JSON.parse(json)).sort()).toEqual(["elapsed", "listeners", "queue", "ready", "track"]);
  expect(html).not.toContain("<!-- ");
  // Every picture and font it asks for is there, under an address that can be kept forever.
  const files = new Set(html.match(/\/[\w-]+\.(avif|woff2|svg)\?\w+/g));
  expect(files.size).toBeGreaterThan(15);
  for (const file of files) expect([file, (await fetch(base + file)).status]).toEqual([file, 200]);
  expect(html).not.toMatch(/\/[\w-]+\.(avif|woff2)["')]/);
});

test("the admin can reorder, remove, skip and ban", async () => {
  await request("filler"); // plays, and holds up the rest
  await until("filler", () => started("filler"));
  for (const name of ["refused", "slow1", "banned"]) await request(name);
  const names = async () => (await waiting()).map((song) => song.replaceAll("_", ""));
  const [refused, slow, banned] = (await state()).queue.map((song) => song.queue_id);
  await asAdmin("/queue", "PUT", [banned, refused]); // slow1 is missing, so it goes last
  expect(await names()).toEqual(["banned", "refused", "slow1"]);
  expect((await asAdmin("/queue", "PUT", { no: "list" })).status).toBe(400);
  await asAdmin(`/queue/${slow}`, "DELETE");
  expect(await names()).toEqual(["banned", "refused"]);

  await until("file", () => saved("banned").exists());
  await skip();
  await until("next song", () => started("banned"));
  await asAdmin(`/banned/${id("banned")}`, "PUT"); // while it plays
  await until("song after it", () => started("refused"));
  expect(await (await request("banned")).json()).toEqual({ error: "That song's banned from this station. Try requesting something else." });
  const lists = await (await asAdmin("")).json() as Record<"saved" | "banned", { source_id: string; title: string; uploader: string | null }[]>;
  expect(lists.banned).toEqual([{ source_id: id("banned"), title: `Song ${id("banned")}`, uploader: "Channel" }]);
  expect(lists.saved.map((song) => song.source_id)).not.toContain(id("banned"));
  await asAdmin(`/banned/${id("banned")}`, "DELETE");
  expect((await request("banned")).ok).toBe(true);
  await skip();
  await until("song", () => started("banned"));
  await skip();
});

test("nobody else can", async () => {
  for (const [path, method] of [["", "GET"], ["/skip", "POST"], ["/queue", "PUT"], ["/queue/1", "DELETE"], [`/banned/${id("x")}`, "PUT"], [`/banned/${id("x")}`, "DELETE"]]) {
    expect([path, method, (await fetch(`${base}/api/admin${path}`, { method })).status]).toEqual([path, method, 401]);
  }
  expect((await fetch(`${base}/api/skip`, { method: "POST" })).status).toBe(404);
});

test("the station keeps playing when the downloader dies", async () => {
  // Before its song can start: a cached request goes first, and the song waits its turn.
  await request("slowwait");
  downloader.kill("SIGKILL");
  await until("offline", () => ready(false));
  await request("refused");
  await until("cached request", () => started("refused"));
  expect(await waiting()).toEqual([id("slowwait")]);
  await skip();
  downloader = startDownloader();
  await until("waiting song", () => started("slowwait"));

  // In the middle of its song: what has arrived is played, then the station moves on.
  downloader.kill("SIGKILL");
  await until("something else", async () => ![id("slowwait"), null].includes(await playing()), 25_000);
  downloader = startDownloader();
  await until("file", () => saved("slowwait").exists());
  expect(await isIntact("slowwait")).toBe(true);
}, 60_000);

test("downloads survive cuts, a dead downloader and a server restart", async () => {
  // Replace the direct downloader with one behind a connection we can cut.
  downloader.kill("SIGKILL");
  await until("offline", () => ready(false));
  const sockets = new Set<Socket>();
  const proxy = createServer((a) => {
    const b = connect(port, "127.0.0.1");
    for (const [x, y] of [[a, b], [b, a]] as const) {
      sockets.add(x);
      x.on("error", () => y.destroy()).on("close", () => y.destroy());
      x.pipe(y);
    }
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const through = `http://127.0.0.1:${(proxy.address() as { port: number }).port}`;
  downloader = startDownloader(through);
  await until("downloader", () => ready(true));

  await request("slowcut");
  await until("song", () => started("slowcut"));
  for (const socket of sockets) socket.destroy();
  await until("cut noticed", () => ready(false));
  await until("reconnected", () => ready(true));
  downloader.kill("SIGKILL");
  await until("death noticed", () => ready(false));
  expect(await playing()).toBe(id("slowcut"));
  downloader = startDownloader(through);
  await until("file", () => saved("slowcut").exists());
  expect(await isIntact("slowcut")).toBe(true);

  await request("slownext"); // waits behind the song that is playing
  await until("arriving", () => readdirSync(join(dir, "downloads")).some((name) => name.endsWith(".part")));
  server.kill("SIGKILL");
  await server.exited;
  server = startServer();
  await until("song after restart", () => started("slownext"), 20_000);
  await until("file", () => saved("slownext").exists());
  expect(await isIntact("slownext")).toBe(true);
  proxy.close();
}, 60_000);
