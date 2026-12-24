import type { ServerWebSocket } from "bun";
import { describeTrack } from "./db";
import { broadcast } from "./listeners";
import { appendIncoming, beginIncoming, cached, endIncoming, incoming, pruneCache } from "./songs";
import { dropSong, nowPlaying, queue, trackChanged } from "./station";

/**
 * The downloader keeps no state the server depends on. The server asks for one song at a
 * time, from the first byte it is missing, and asks again whenever a downloader connects.
 */
export interface ProviderData {
  role: "provider";
  seen: number;
}
type Provider = ServerWebSocket<ProviderData>;

type Message =
  | { type: "pong" }
  | { type: "info"; title: string; uploader: string | null; duration_sec: number | null }
  | { type: "done"; size: number }
  | { type: "error"; message: string };

let provider: Provider | null = null;

export const providerReady = () => provider !== null;

function setProvider(next: Provider | null): void {
  provider?.terminate();
  provider = next;
  broadcast({ ready: providerReady() });
}

setInterval(() => {
  if (!provider) return;
  if (Date.now() - provider.data.seen > 8000) setProvider(null); // cut off without a goodbye
  else provider.send('{"type":"ping"}');
}, 2000);

export function openProvider(ws: Provider): void {
  setProvider(ws); // the newest connection wins, so a dead one can't block recovery
  console.log("[provider] connected");
  if (incoming) ask();
  else requestNext();
}

export function closeProvider(ws: Provider): void {
  if (ws !== provider) return;
  console.log("[provider] disconnected");
  setProvider(null);
}

function ask(): void {
  if (incoming) provider?.send(JSON.stringify({ type: "need", id: incoming.id, offset: incoming.bytes }));
}

/** Starts on the first queued song we don't have, unless one is already on its way. */
export function requestNext(): void {
  if (incoming) return;
  const song = queue.find((queued) => !cached.has(queued.source_id));
  if (!song) return;
  beginIncoming(song.source_id);
  ask();
}

export function onProviderMessage(ws: Provider, data: string | Uint8Array): void {
  if (ws !== provider) return;
  ws.data.seen = Date.now();
  if (typeof data !== "string") return appendIncoming(data);

  const message = JSON.parse(data) as Message;
  if (message.type === "pong" || !incoming) return;
  const { id, bytes } = incoming;

  if (message.type === "info") {
    describeTrack(id, message.title, message.uploader, message.duration_sec);
    trackChanged(id);
    return;
  }

  const error = message.type === "error" ? message.message : bytes === message.size ? null : "Only part of it came through. Try requesting it again.";
  endIncoming(error === null);
  if (error === null) {
    const { track } = nowPlaying();
    pruneCache(new Set([id, ...queue.map((song) => song.source_id), ...(track ? [track.source_id] : [])]));
  } else {
    console.error(`[provider] ${id}: ${error}`);
    dropSong(id);
    broadcast({ failed: { id, reason: error.replace(/^ERROR: (\[\w+\] )?([\w-]{11}: )?/, "") } });
  }
  requestNext();
}
