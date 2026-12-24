import type { ClientMessage, QueuedTrack, ServerMessage, State, Track } from "../state";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const audio = $<HTMLAudioElement>("audio");
const play = $("play"), tape = $("tape"), link = $<HTMLInputElement>("link"), reply = $("reply");

const state: State = JSON.parse($("state").textContent!);
let startedAt = 0; // when the current song began, on this page's clock
let playing = false;

// ---------- the tapes ----------

/** Shell, first stripe, second stripe. A song always gets the same tape. */
const TAPES = [
  ["#2b2e36", "#d8412f", "#f08a24"], ["#d9d4c7", "#1f7a78", "#e3b34c"], ["#4a3a30", "#b4502a", "#e9b872"],
  ["#2b2e36", "#4c7d3b", "#f0c93a"], ["#d9d4c7", "#223a70", "#d8412f"], ["#39414f", "#8c2f45", "#e58aa0"],
] as const;

function paint(element: HTMLElement, id: string): void {
  const sum = [...id].reduce((total, letter) => total * 31 + letter.charCodeAt(0) >>> 0, 7);
  TAPES[sum % TAPES.length]!.forEach((color, i) => element.style.setProperty(["--shell", "--one", "--two"][i]!, color));
}

/** What someone would write on a tape: no "(Official Video) [4K Remaster]". */
const tidy = (title: string) =>
  title.replace(/\s*[([][^)\]]*\b(official|video|audio|lyrics?|visuali[sz]er|remaster(ed)?|hd|hq|4k|mv|m\/v)\b[^)\]]*[)\]]/gi, "")
    .replace(/\s+M\/V$/i, "").trim() || title;
/** "Artist - Song" becomes a song and an artist; other titles keep the channel's name. */
function label({ title, uploader }: Track): { song: string; artist: string } {
  const [, artist, song] = tidy(title).match(/^(.+?) [-–—] (.+)$/) ?? [];
  return song && artist ? { song, artist } : { song: tidy(title), artist: uploader ?? "" };
}
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

const still = matchMedia("(prefers-reduced-motion: reduce)");
let shown: string | null = null;

async function showTrack(): Promise<void> {
  const { track } = state;
  startedAt = performance.now() - state.elapsed * 1000;
  const id = track?.source_id ?? "";
  const swap = shown !== null && shown !== id;
  const animate = swap && !still.matches && !document.hidden;
  shown = id;
  if (animate && !tape.classList.contains("empty")) {
    tape.className = "tape eject";
    await new Promise((resolve) => setTimeout(resolve, 330));
    if (shown !== id) return; // changed again meanwhile
  }
  tape.className = `tape${track ? "" : " empty"}${animate ? " insert" : ""}`;
  if (animate && track && playing) setTimeout(() => clack(0.5), 330);
  if (track) {
    paint(tape, id);
    const { song, artist } = label(track);
    $("title").textContent = song;
    $("title").className = song.length < 17 ? "short" : "";
    $("title").title = track.title;
    $("artist").textContent = artist;
    $("length").textContent = track.duration_sec ? clock(track.duration_sec) : "";
  }
  document.title = track ? `${tidy(track.title)} on chanson.live` : "chanson.live";
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = track && new MediaMetadata({ title: label(track).song, artist: label(track).artist });
  }
  showProgress();
}

function showQueue(): void {
  const list = $("queue");
  const old = new Map([...list.children].map((item) => [(item as HTMLElement).dataset.id, item as HTMLElement]));
  list.replaceChildren(...state.queue.map((track) => old.get(String(track.queue_id)) ?? spine(track)));
  state.queue.forEach((track, i) => {
    const [title, length] = list.children[i]!.children as unknown as [HTMLElement, HTMLElement];
    title.textContent = track.duration_sec === null ? "Fetching from YouTube…" : tidy(track.title);
    length.textContent = track.duration_sec === null ? "" : clock(track.duration_sec);
  });
}

function spine(track: QueuedTrack): HTMLElement {
  const item = document.createElement("li");
  item.className = "spine";
  item.dataset.id = String(track.queue_id);
  item.append(document.createElement("b"), document.createElement("span"));
  paint(item, track.source_id);
  return item;
}

// ---------- counter and reels ----------

const [supply, takeup] = [$("supply"), $("takeup")];
const hubs = [...document.querySelectorAll(".hub")].map((hub) =>
  hub.animate([{ rotate: "0deg" }, { rotate: "-360deg" }], { duration: 1000, iterations: Infinity }));
hubs.forEach((hub) => hub.pause());
let speeds = [1, 1];

function showProgress(): void {
  const { track } = state;
  const elapsed = track ? Math.max(0, (performance.now() - startedAt) / 1000) : 0;
  showCounter(Math.min(elapsed, track?.duration_sec ?? Infinity));

  // A real cassette: 11 mm hubs, 25 mm full, tape moving at 47.6 mm a second.
  const done = track?.duration_sec ? Math.min(1, elapsed / track.duration_sec) : 0;
  const radius = (share: number) => Math.sqrt(11 ** 2 + share * (25 ** 2 - 11 ** 2));
  const radii = [radius(1 - done), radius(done)];
  supply.style.transform = `scale(${radii[0]! / 25})`;
  takeup.style.transform = `scale(${radii[1]! / 25})`;
  speeds = radii.map((r) => 47.6 / (2 * Math.PI * r));
  if (spinning) hubs.forEach((hub, i) => (hub.playbackRate = speeds[i]!));
}

const drums: HTMLElement[] = [];
function showCounter(seconds: number): void {
  const digits = clock(seconds).replace(":", "").padStart(4, "0");
  if (drums.length === 0) {
    for (let i = 0; i < 4; i++) {
      const drum = document.createElement("b"), slot = document.createElement("span");
      drum.textContent = "0\n1\n2\n3\n4\n5\n6\n7\n8\n9";
      slot.append(drum);
      if (i === 2) $("counter").append(Object.assign(document.createElement("i"), { textContent: ":" }));
      $("counter").append(slot);
      drums.push(drum);
    }
  }
  drums.forEach((drum, i) => (drum.style.transform = `translateY(${-10 * Number(digits.at(i - 4))}%)`));
}

/** The motor takes a moment to reach speed, and to stop. */
let spinning = false;
function spin(on: boolean): void {
  if (on === spinning || still.matches) return;
  spinning = on;
  const from = performance.now();
  hubs.forEach((hub) => hub.play());
  const ramp = (now: number) => {
    if (spinning !== on) return;
    const part = Math.min(1, Math.max(0, now - from) / 450);
    hubs.forEach((hub, i) => (hub.playbackRate = speeds[i]! * Math.max(0.01, on ? part : 1 - part)));
    if (part < 1) requestAnimationFrame(ramp);
    else if (!on) hubs.forEach((hub) => hub.pause());
  };
  requestAnimationFrame(ramp);
}

// ---------- headphone cords ----------

const CORDS = ["#17233f", "#8c2f45", "#f7f3e8", "#1f7a78", "#4a3a30"];

function showListeners(): void {
  const { listeners } = state;
  const others = Math.max(0, listeners - (playing ? 1 : 0));
  const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
  $("listeners").textContent = attempt > 0 && !connected() ? "Lost the signal. Reconnecting…"
    : playing && !connected() ? "Tuning in…"
    : !playing ? (listeners ? `${people(listeners)} listening` : "Nobody's plugged in yet")
    : others > 0 ? `You and ${people(others)} listening` : "Just you, for now";

  const cords = $("cords");
  const live = [...cords.children].filter((cord) => !cord.classList.contains("out"));
  const wanted = [...Array(Math.min(others, playing ? 5 : 6)).keys()].map(String);
  if (playing) wanted.push("you");
  for (const cord of live) {
    if (wanted.includes((cord as SVGElement).dataset.who!)) continue;
    cord.classList.add("out");
    setTimeout(() => cord.remove(), still.matches ? 0 : 300);
  }
  for (const who of wanted) {
    if (live.some((cord) => (cord as SVGElement).dataset.who === who)) continue;
    cords.insertAdjacentHTML(who === "you" ? "beforeend" : "afterbegin", cord(who));
  }
}

function cord(who: string): string {
  const color = who === "you" ? "#f0591d" : CORDS[Number(who) % CORDS.length]!;
  const lean = who === "you" ? 30 : [-26, 18, -40, 8, -14, 24][Number(who)]!;
  return `<svg class="cord" data-who="${who}" viewBox="0 0 22 112"><path d="M11 66C11 30 ${11 + lean} 20 ${11 + lean} -60" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"/><path d="M8 96h6v16H8z" fill="#c9a24a"/><rect x="3" y="58" width="16" height="40" rx="4" fill="${color}"/><path d="M3 88h16M3 83h16" stroke="#0003" stroke-width="2"/></svg>`;
}

// ---------- sound of the keys ----------

let context: AudioContext | undefined;
/** Opening the sound engine can block for half a second, so it never happens between Play and the music. */
const warmUp = () => void (context ??= new AudioContext());
addEventListener("pointermove", ({ pointerType }) => pointerType === "mouse" && warmUp(), { once: true });
audio.addEventListener("playing", warmUp, { once: true });

function clack(strength = 1): void {
  navigator.vibrate?.(8);
  if (!context) return;
  void context.resume();
  const length = context.sampleRate * 0.045;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length / 9)) + Math.sin(i / 38) * Math.exp(-i / (length / 5)) * 0.6;
  const source = new AudioBufferSourceNode(context, { buffer });
  source.connect(new GainNode(context, { gain: 0.16 * strength })).connect(context.destination);
  source.start();
}

// ---------- connection ----------

let socket: WebSocket;
let peer: RTCPeerConnection | undefined;
let attempt = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
const stream = new MediaStream();

const connected = () => peer?.connectionState === "connected";
const send = (message: ClientMessage) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify(message));

function connect(): void {
  clearTimeout(retry);
  const ws = (socket = new WebSocket(`${location.origin.replace("http", "ws")}/ws`));
  ws.onopen = () => playing && send({ play: true });
  ws.onmessage = ({ data }) => {
    const { offer, failed, ...changes } = JSON.parse(data) as ServerMessage;
    if (offer) answer(offer).catch(() => ws.close());
    if (failed && requested.delete(failed.id)) say(`YouTube didn't give us that song: ${failed.reason}`);
    update(changes);
  };
  ws.onclose = () => {
    if (ws !== socket) return;
    peer?.close();
    retry = setTimeout(connect, Math.min(10_000, 500 * 2 ** attempt++) * (0.5 + Math.random() / 2));
    showStatus();
  };
}

async function answer(sdp: string): Promise<void> {
  peer?.close();
  const pc = (peer = new RTCPeerConnection());
  pc.ontrack = ({ track }) => {
    stream.getTracks().forEach((old) => stream.removeTrack(old));
    stream.addTrack(track);
    if (playing) start();
  };
  pc.onconnectionstatechange = () => {
    if (pc !== peer) return;
    if (pc.connectionState === "connected") attempt = 0;
    if (pc.connectionState === "failed") socket.close();
    // Phones changing networks: give it a moment, then start over.
    if (pc.connectionState === "disconnected") setTimeout(() => pc.connectionState === "disconnected" && pc === peer && socket.close(), 3000);
    showStatus();
  };
  await pc.setRemoteDescription({ type: "offer", sdp });
  const local = await pc.createAnswer();
  if (!/stereo=1/.test(local.sdp!)) local.sdp = local.sdp!.replace(/(a=fmtp:\d+ )/, "$1stereo=1;");
  await pc.setLocalDescription(local);
  send({ answer: local.sdp!.match(/a=fingerprint:sha-256 (\S+)/i)![1] });
}

addEventListener("online", () => socket.readyState === WebSocket.CLOSED && connect());

// ---------- controls ----------

const start = () => {
  audio.srcObject ??= stream; // not sooner: a silent stream keeps the page "loading"
  return audio.play().catch((error: DOMException) => error.name === "NotAllowedError" && press(false));
};

function press(on: boolean): void {
  if (on === playing) return;
  playing = on;
  send({ play: on });
  if (on) void start();
  else audio.pause();
  state.listeners = Math.max(0, state.listeners + (on ? 1 : -1)); // the server confirms in a moment
  showStatus();
}

function showStatus(): void {
  play.setAttribute("aria-pressed", String(playing));
  document.body.classList.toggle("connecting", playing && !connected());
  spin(playing && connected() && state.track !== null);
  showListeners();
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = playing ? "playing" : "paused";
}

play.onclick = () => { press(true); clack(); };
$("stop").onclick = () => { press(false); clack(0.8); };
audio.onpause = () => press(false); // from the lock screen or a headset
if ("mediaSession" in navigator) {
  navigator.mediaSession.setActionHandler("play", () => press(true));
  navigator.mediaSession.setActionHandler("pause", () => press(false));
}
// Space works like the big key it is, wherever you are except in another control.
for (const type of ["keydown", "keyup"] as const) {
  addEventListener(type, (event) => {
    if (event.code !== "Space" || (event.target as Element).closest("input, a, button:not(.key)")) return;
    event.preventDefault();
    if (type === "keydown" && !event.repeat) $(playing ? "stop" : "play").click();
  });
}

const volume = $("volume").querySelector("input")!;
audio.volume = 0.5;
if (audio.volume === 0.5) {
  volume.value = localStorage.getItem("volume") ?? "1";
  audio.volume = Number(volume.value);
  volume.oninput = () => {
    audio.volume = Number(volume.value);
    localStorage.setItem("volume", volume.value);
  };
} else $("volume").hidden = true; // iPhones only allow their own buttons

const meter = $("meter");
let lit = 0;
setInterval(async () => {
  let level = 0;
  if (playing && !document.hidden) {
    connected() && (await peer!.getStats()).forEach((stat) => (level ||= stat.type === "inbound-rtp" ? stat.audioLevel : 0));
  }
  // Seven lamps, 4 dB apart, lit up to the loudest and falling one at a time.
  const loud = level > 0 ? Math.min(7, Math.max(0, Math.round(7.5 + 5 * Math.log10(level)))) : 0;
  if (loud === lit) return;
  lit = Math.max(loud, lit - 1);
  meter.style.setProperty("--level", String(lit));
}, 100);
setInterval(() => document.hidden || showProgress(), 1000);

// ---------- hotline ----------

const requested = new Set<string>();
const open = reply.textContent!;
let usual = open;
let quiet: ReturnType<typeof setTimeout> | undefined;

function say(text: string): void {
  reply.textContent = text;
  clearTimeout(quiet);
  quiet = setTimeout(() => (reply.textContent = usual), 8000);
}

$<HTMLFormElement>("hotline").onsubmit = async (event) => {
  event.preventDefault();
  clack(0.7);
  const url = link.value.trim();
  say("Calling it in…");
  try {
    const response = await fetch("/api/queue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
    const { error, track } = await response.json();
    if (error) return say(error);
    requested.add(track.source_id);
    link.value = "";
    say("Request taken.");
  } catch {
    say("No connection. Check your internet and press Request again.");
  }
};

function showReady(): void {
  link.disabled = !state.ready;
  link.placeholder = state.ready ? "Paste a YouTube link" : "Closed right now";
  reply.textContent = usual = state.ready ? open : "New songs can't be fetched at the moment. The radio plays on.";
  $("hotline").querySelector("button")!.disabled = !state.ready;
}

function update(changes: Partial<State>): void {
  Object.assign(state, changes);
  if (changes.track !== undefined) void showTrack().then(showStatus);
  if (changes.queue) showQueue();
  if (changes.listeners !== undefined) showListeners();
  if (changes.ready !== undefined) showReady();
}

update({ ...state });
connect();
