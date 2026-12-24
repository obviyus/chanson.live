import type { ClientMessage, QueuedTrack, ServerMessage, State, Track } from "../state";
import { admin } from "./admin";
import { type Jack, wires } from "./wires";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const audio = $<HTMLAudioElement>("audio");
const play = $("play"), tape = $("tape"), lid = $("lid"), link = $<HTMLInputElement>("link"), reply = $("reply");

const state: State = JSON.parse($("state").textContent!);
let startedAt = 0; // when the current song began, on this page's clock
let playing = false;

// ---------- the tapes ----------

/** Shell, first stripe, second stripe. A song always gets the same tape. */
const TAPES = [
  ["coal", "#d8412f", "#f08a24"], ["cream", "#1f7a78", "#e3b34c"], ["brown", "#b4502a", "#e9b872"],
  ["coal", "#4c7d3b", "#e8b92a"], ["cream", "#223a70", "#d8412f"], ["slate", "#8c2f45", "#e58aa0"],
] as const;

function paint(element: HTMLElement, id: string): string {
  const sum = [...id].reduce((total, letter) => total * 31 + letter.charCodeAt(0) >>> 0, 7);
  const [shell, one, two] = TAPES[sum % TAPES.length]!;
  element.style.setProperty("--one", one);
  element.style.setProperty("--two", two);
  return shell;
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
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function showTrack(): Promise<void> {
  const { track } = state;
  startedAt = performance.now() - state.elapsed * 1000;
  const id = track?.source_id ?? "";
  const swap = shown !== null && shown !== id;
  const animate = swap && !still.matches && !document.hidden;
  shown = id;
  if (swap) peek(false);
  if (animate) {
    lid.classList.add("open");
    clack(0.4);
    await pause(240);
    if (!tape.classList.contains("empty")) {
      tape.classList.add("eject");
      await pause(420);
    }
    if (shown !== id) return; // changed again meanwhile
  }
  tape.className = `tape${track ? ` ${paint(tape, id)}` : " empty"}${animate ? " insert" : ""}`;
  if (animate) void pause(track ? 500 : 0).then(async () => {
    if (shown !== id) return;
    tape.classList.remove("insert"); // back behind the lid
    lid.classList.remove("open");
    await pause(180);
    clack(0.7);
  });
  if (track) {
    const { song, artist } = label(track);
    write("A", song, artist);
    $("title").title = track.title;
    $("length").textContent = track.duration_sec ? clock(track.duration_sec) : "";
  }
  document.title = track ? `${tidy(track.title)} on chanson.live` : "chanson.live, one shared radio";
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = track && new MediaMetadata({ title: label(track).song, artist: label(track).artist });
  }
  showProgress();
}

function write(side: string, song: string, artist: string): void {
  $("side").textContent = side;
  $("title").textContent = song;
  $("title").className = song.length < 17 ? "short" : "";
  $("artist").textContent = artist;
}

/** Stop, pressed when nothing plays, opens the lid. Then a tap turns the tape over. */
function peek(on: boolean): void {
  if (on === tape.classList.contains("peek") || (on && !state.track)) return;
  tape.classList.toggle("peek", on);
  lid.classList.toggle("open", on);
  clack(on ? 0.5 : 0.8, on ? 1.4 : 1);
  if (!on && $("side").textContent === "B" && state.track) {
    const { song, artist } = label(state.track);
    write("A", song, artist);
  }
}
tape.onclick = async () => {
  if (!tape.classList.contains("peek") || tape.classList.contains("over")) return;
  tape.classList.add("over");
  clack(0.3, 2);
  await pause(still.matches ? 0 : 250);
  const { song, artist } = label(state.track!);
  if (tape.classList.contains("peek")) $("side").textContent === "A" ? write("B", "Blank, for now", "call the hotline below") : write("A", song, artist);
  await pause(still.matches ? 0 : 260);
  tape.classList.remove("over");
};

function showQueue(): void {
  const list = $("queue");
  if (staff.busy()) return;
  const old = new Map([...list.children].map((item) => [(item as HTMLElement).dataset.id, item as HTMLElement]));
  const items = state.queue.map((track) => old.get(String(track.queue_id)) ?? spine(track));
  // Left alone when nothing moved: putting a case back would play its arrival again.
  if (items.length !== old.size || items.some((item, i) => item !== list.children[i])) list.replaceChildren(...items);
  state.queue.forEach((track, i) => {
    const title = list.children[i]!.querySelector("i")!, length = list.children[i]!.querySelector("span")!;
    title.textContent = track.duration_sec === null ? "Taping off YouTube…" : tidy(track.title);
    length.textContent = track.duration_sec === null ? "" : clock(track.duration_sec);
  });
}

function spine(track: QueuedTrack): HTMLElement {
  const item = document.createElement("li");
  item.className = "spine";
  item.dataset.id = String(track.queue_id);
  item.innerHTML = "<b><i></i></b><span></span>";
  paint(item, track.source_id);
  staff.equip(item, track);
  return item;
}

const staff = admin({
  current: () => state.track,
  order(ids) {
    const place = ({ queue_id }: QueuedTrack) => ids.indexOf(queue_id) >>> 0; // unknown ones last
    state.queue.sort((a, b) => place(a) - place(b));
    showQueue();
  },
  say, clack,
});

// ---------- counter and reels ----------

const [supply, takeup] = [$("supply"), $("takeup")];
const hubs = [...document.querySelectorAll(".hub")].map((hub) =>
  hub.animate([{ rotate: "0deg" }, { rotate: "-360deg" }], { duration: 1000, iterations: Infinity }));
hubs.forEach((hub) => hub.pause());
// The reels turn under a finger too.
let turning: { x: number; id: number } | undefined;
$("window").onpointerdown = ({ clientX, pointerId }) => {
  turning = { x: clientX, id: pointerId };
  $("window").setPointerCapture(pointerId);
};
$("window").onpointermove = ({ clientX, pointerId }) => {
  if (turning?.id !== pointerId) return;
  const moved = clientX - turning.x;
  hubs.forEach((hub, i) => (hub.currentTime = Math.max(0, Number(hub.currentTime) + 1e6 - moved * 9 * speeds[i]!) % 1000));
  if (Math.floor(clientX / 14) !== Math.floor(turning.x / 14)) clack(0.18, 2.4);
  turning.x = clientX;
};
$("window").onpointerup = $("window").onpointercancel = () => (turning = undefined);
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

// ---------- listeners and their wires ----------

const player = $("player");
let protest = "";

/** Every place a jack can be, in the order they open: the top, down both sides, then along the bottom until they meet. */
const JACKS: Jack[] = [
  ...[0, 1, 2, 3, 4, 5, -1, -2, -3, -4].map((i) => ({ x: 672 + i * 97.9, y: 102, out: [0, -1] as const, along: (i + 4) / 9 })),
  ...Array.from({ length: 12 }, (_, i) => [{ x: 75, out: [-1, 0] as const }, { x: 1307, out: [1, 0] as const }].map((side) => ({ ...side, y: 301 + i * 93.5, along: i / 11 }))).flat(),
  ...[0, 9, 1, 8, 2, 7, 3, 6, 4, 5].map((i) => ({ x: 250 + i * 97.9, y: 1530, out: [0, 1] as const, along: i / 9 })),
];
/** What the radio thinks of that many other listeners. */
const CROWD: [number, string][] = [
  [6, "Out of jacks. We've drilled another one."], [10, "Top's full. Try the sides."], [22, "This was sold as a personal stereo."],
  [34, "Now the bottom. Nobody pick it up."], [44, "That's every jack we could fit. The rest of you, share."],
];
let crowd = Infinity;

const cords = wires({
  canvas: $<HTMLCanvasElement>("wires"), headphones: $("phones"), note: $("note"), plugs: $<HTMLImageElement>("plugs"), extras: $<HTMLImageElement>("jacks"),
  layout() {
    const desk = $("desk").getBoundingClientRect(), box = player.getBoundingClientRect(), rest = $("rest").getBoundingClientRect(), unit = box.width / 1498;
    const [left, top] = [box.left - desk.left, box.top - desk.top], narrow = rest.left < box.left + box.width / 2;
    return {
      jacks: JACKS.map((jack) => ({ ...jack, x: left + jack.x * unit, y: top + jack.y * unit })),
      cm: 96 * unit,
      body: { x: left + 116 * unit, y: top + 133 * unit, width: 1151 * unit, height: 1387 * unit, radius: 80 * unit },
      phones: { x: rest.left - desk.left, y: rest.top - desk.top, width: rest.width },
      home: narrow ? 0 : 5, narrow,
    };
  },
  makeRoom(level, smoothly) {
    const { classList } = document.documentElement;
    classList.toggle("making-room", smoothly);
    classList.toggle("crowded", level > 0);
    classList.toggle("packed", level > 1);
    if (smoothly) clack(0.5, 0.5);
  },
  onPlug: (inserted) => press(inserted),
  onYank() {
    protest = ["Hey! Someone was listening.", "Rude. You have your own wire.", "They'll plug that back in."][Math.floor(Math.random() * 3)]!;
    showListeners();
    setTimeout(() => { protest = ""; showListeners(); }, 2600);
  },
  onClick: (strength) => clack(strength, 1.5),
});

function showListeners(): void {
  const { listeners } = state;
  const others = Math.max(0, listeners - (playing ? 1 : 0));
  const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
  $("listeners").textContent = protest
    || (attempt > 0 && !connected() ? "Lost the signal. Reconnecting…"
    : playing && !connected() ? "Tuning in…"
    : !playing ? (listeners ? `${people(listeners)} listening. Plug in!` : "No one listening. Plug in!")
    : others > 0 ? `You and ${people(others)} listening` : "Just you, for now");
  cords.others(others);
  const joke = CROWD.findLast(([from]) => others >= from && crowd < from);
  if (joke) say(joke[1]);
  crowd = crowd === Infinity ? others : Math.max(crowd, others);
}

// ---------- sound of the keys ----------

let context: AudioContext | undefined;
/** Opening the sound engine can block for half a second, so it never happens between Play and the music. */
const warmUp = () => void (context ??= new AudioContext());
addEventListener("pointermove", ({ pointerType }) => pointerType === "mouse" && warmUp(), { once: true });
audio.addEventListener("playing", warmUp, { once: true });

function clack(strength = 1, pitch = 1): void {
  navigator.vibrate?.(8);
  if (!context) return;
  void context.resume();
  const length = context.sampleRate * 0.045;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length / 9)) + Math.sin((i * pitch) / 38) * Math.exp(-i / (length / 5)) * 0.6;
  const source = new AudioBufferSourceNode(context, { buffer });
  source.connect(new GainNode(context, { gain: 0.16 * strength })).connect(context.destination);
  source.start();
}

// ---------- connection ----------

let socket: WebSocket;
let peer: RTCPeerConnection | undefined;
let attempt = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
let stream = new MediaStream();

const connected = () => peer?.connectionState === "connected";
const send = (message: ClientMessage) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify(message));

function connect(): void {
  clearTimeout(retry);
  const ws = (socket = new WebSocket(`${location.origin.replace("http", "ws")}/ws`));
  ws.onopen = () => playing && send({ play: true });
  ws.onmessage = ({ data }) => {
    const { offer, failed, ...changes } = JSON.parse(data) as ServerMessage;
    if (offer) answer(offer).catch(() => ws.close());
    if (failed && requested.delete(failed.id)) say(`Couldn't get that song: ${failed.reason}`);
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
    // Always a new stream: Chrome can miss a track that joins one it is already waiting on.
    stream = new MediaStream([track]);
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
  if (audio.srcObject !== stream) audio.srcObject = stream; // not sooner: a silent stream keeps the page "loading"
  return audio.play().catch((error: DOMException) => error.name === "NotAllowedError" && press(false));
};

function press(on: boolean): void {
  if (on === playing) return;
  playing = on;
  send({ play: on });
  if (on) {
    peek(false);
    void start();
    cords.plugIn();
  } else audio.pause();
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
$("stop").onclick = () => { playing ? press(false) : peek(!tape.classList.contains("peek")); clack(0.8); };
audio.onpause = () => press(false); // from the lock screen or a headset
if ("mediaSession" in navigator) {
  navigator.mediaSession.setActionHandler("play", () => press(true));
  navigator.mediaSession.setActionHandler("pause", () => press(false));
}
// Space works like the big key it is, wherever you are except in another control.
for (const type of ["keydown", "keyup"] as const) {
  addEventListener(type, (event) => {
    if (event.code !== "Space" || (event.target as Element).closest("input, a, summary, button:not(.key)")) return;
    event.preventDefault();
    if (type === "keydown" && !event.repeat) $(playing ? "stop" : "play").click();
  });
}

const volume = $("volume").querySelector("input")!;
audio.volume = 0.5;
const adjustable = audio.volume === 0.5; // iPhones only allow their own buttons, and mute
volume.value = (adjustable && localStorage.getItem("volume")) || "1";
const setVolume = () => {
  const level = Number(volume.value);
  $("volume").style.setProperty("--at", volume.value);
  audio.muted = level === 0;
  if (adjustable) audio.volume = level;
};
setVolume();
let notch = Number(volume.value);
volume.oninput = () => {
  if (Math.round(notch * 10) !== Math.round(Number(volume.value) * 10)) clack(0.22, 2.2);
  notch = Number(volume.value);
  setVolume();
  if (adjustable) localStorage.setItem("volume", volume.value);
  else say(audio.muted ? "Muted." : "Use your phone's own buttons for volume. All the way left mutes.");
};

// The screws turn. They should not.
document.querySelectorAll<HTMLElement>(".screw").forEach((screw) => {
  let turns = 0;
  screw.onclick = () => {
    screw.style.setProperty("--turns", String(++turns));
    clack(0.35, 1.8);
    if (turns % 4 === 0) say(["Careful. That one holds the radio together.", "It was fine the way it was.", "Righty tighty. You'll strip the thread."][(turns / 4 - 1) % 3]!);
  };
});

// The reflection in the glass moves with the mouse, or with the phone.
let lean = 0, leaning = 0;
const leanTo = (to: number) => {
  lean = Math.max(-1, Math.min(1, to));
  if (!still.matches) leaning ||= requestAnimationFrame(() => { leaning = 0; lid.style.setProperty("--lean", lean.toFixed(2)); });
};
addEventListener("pointermove", ({ pointerType, clientX }) => pointerType === "mouse" && leanTo((clientX / innerWidth) * 2 - 1), { passive: true });
if (matchMedia("(pointer: coarse)").matches) addEventListener("deviceorientation", ({ gamma }) => gamma !== null && leanTo(gamma / 30));

const meter = $("meter");
let lit = 0, usualLevel = 0, lastBeat = 0;
setInterval(async () => {
  let level = 0;
  if (playing && !document.hidden) {
    connected() && (await peer!.getStats()).forEach((stat) => (level ||= stat.type === "inbound-rtp" ? stat.audioLevel : 0));
  }
  // A jump in loudness is a beat, and runs down the wires.
  if (level > usualLevel * 1.12 && level > 0.01 && performance.now() - lastBeat > 280) {
    lastBeat = performance.now();
    cords.beat();
  }
  usualLevel += (level - usualLevel) * 0.25;
  // Seven lamps, 4 dB apart, lit up to the loudest and falling one at a time.
  const loud = level > 0 ? Math.min(7, Math.max(0, Math.round(7.5 + 5 * Math.log10(level)))) : 0;
  if (loud === lit) return;
  lit = Math.max(loud, lit - 1);
  meter.style.setProperty("--level", String(lit));
}, 100);
setInterval(() => document.hidden || showProgress(), 1000);

// ---------- hotline ----------

const requested = new Set<string>();
let usual = "";
let quiet: ReturnType<typeof setTimeout> | undefined;

function say(text: string): void {
  if (text) reply.textContent = text;
  $("slip").classList.toggle("out", text !== "");
  clearTimeout(quiet);
  if (text && text !== usual) quiet = setTimeout(() => say(usual), 8000);
}

/** The reply to your request. On a short screen the slip comes out below the edge, so go and look. */
function sayBack(text: string): void {
  say(text);
  $("slip").scrollIntoView({ block: "nearest", behavior: still.matches ? "auto" : "smooth" });
}

$<HTMLFormElement>("hotline").onsubmit = async (event) => {
  event.preventDefault();
  clack(0.7);
  const url = link.value.trim();
  sayBack("Calling it in…");
  try {
    const response = await fetch("/api/queue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
    const { error, track } = await response.json();
    if (error) return sayBack(error);
    requested.add(track.source_id);
    link.value = "";
    sayBack("Request taken.");
  } catch {
    sayBack("No connection. Check your internet and press Request again.");
  }
};

function showReady(): void {
  link.disabled = !state.ready;
  link.placeholder = state.ready ? "Paste a YouTube link" : "Closed right now";
  say(usual = state.ready ? "" : "New songs can't be fetched at the moment. The radio plays on.");
  $("hotline").querySelector("button")!.disabled = !state.ready;
}

function update(changes: Partial<State>): void {
  Object.assign(state, changes);
  if (changes.track !== undefined) void showTrack().then(showStatus);
  if (changes.queue) showQueue();
  if (changes.listeners !== undefined) showListeners();
  if (changes.ready !== undefined) showReady();
}

const picture = new Image();
const details = () => {
  player.classList.add("details");
  document.body.classList.add("details");
  // In page order, so the phone's own picture is known before the usual one is asked for.
  for (const image of document.querySelectorAll<HTMLElement>("[data-src]")) image.setAttribute(image.matches("source") ? "srcset" : "src", image.dataset.src!);
};
picture.onload = () => { player.classList.add("ready"); details(); };
picture.onerror = details;
picture.src = getComputedStyle(document.querySelector(".body")!).backgroundImage.match(/url\("?([^")]+)/)![1]!;

update({ ...state });
connect();
