import type { QueuedTrack, Track } from "../state";
import { addToHistory, addToQueue, getQueue, getTrack, isBlacklisted, removeFromQueue, removeSongFromQueue, setQueueOrder } from "./db";
import { broadcast } from "./listeners";
import { cached, deleteSong, incoming, playablePath } from "./songs";
import { OpusFile } from "./webm";

const SILENCE = new Uint8Array([0xfc, 0xff, 0xfe]); // 20 ms, stereo
const MAX_STALL_PACKETS = 250; // 5 s without new audio, then move on

interface Playing {
  track: Track;
  isRequest: boolean;
  audio: OpusFile;
  stalled: number;
  startedAt: number;
}

export let queue: QueuedTrack[] = getQueue();
let playing: Playing | null = null;
let announced: Playing | null = null;
let rotation: string[] = [];

export const nowPlaying = (): { track: Track | null; elapsed: number } => ({
  track: playing && playing.track,
  elapsed: playing ? Math.round((performance.now() - playing.startedAt) / 100) / 10 : 0,
});

/** Re-reads the queue after any change and tells listeners. */
function refreshQueue(): void {
  queue = getQueue();
  broadcast({ queue });
}

export function enqueue(track: Track): void {
  addToQueue(track.id);
  refreshQueue();
}

/** Songs that were requested meanwhile, and are not in the new order, go last. */
export function reorder(ids: number[]): void {
  setQueueOrder([...new Set([...ids, ...queue.map((song) => song.queue_id)])]);
  refreshQueue();
}

export function removeRequest(queueId: number): void {
  removeFromQueue(queueId);
  refreshQueue();
}

export function dropSong(sourceId: string): void {
  removeSongFromQueue(sourceId);
  refreshQueue();
}

export function trackChanged(sourceId: string): void {
  if (playing?.track.source_id === sourceId) {
    playing.track = getTrack(sourceId)!;
    broadcast(nowPlaying());
  }
  refreshQueue();
}

export function skip(): void {
  playing?.audio.close();
  playing = null;
}

/** Called every 20 ms, forever. Never waits: there is always something to send. */
export function nextPacket(): Uint8Array {
  let packet: Uint8Array | null = null;
  while (!packet && (startRequest() || playing || startRotation())) packet = read();

  if (announced !== playing) {
    announced = playing;
    broadcast(nowPlaying());
  }
  return packet ?? SILENCE;
}

/** Requests interrupt the rotation and play in order, but one still downloading never holds up the rest. */
function startRequest(): boolean {
  if (playing?.isRequest) return false;
  const song = queue.find((queued) => playablePath(queued.source_id));
  if (!song) return false;
  skip();
  removeFromQueue(song.queue_id);
  refreshQueue();
  return start(song, true);
}

function start(track: Track, isRequest: boolean): boolean {
  try {
    playing = { track, isRequest, audio: new OpusFile(playablePath(track.source_id)!), stalled: 0, startedAt: performance.now() };
  } catch (error) {
    console.error(`[station] cannot open ${track.source_id}:`, error);
    deleteSong(track.source_id);
    return false;
  }
  addToHistory(track.id, isRequest ? "manual" : "fallback");
  return true;
}

/** The next packet of the current song, or null once it is over. */
function read(): Uint8Array | null {
  if (!playing) return null;
  const { audio, track } = playing;
  let broken: boolean;
  try {
    const packet = audio.next();
    if (packet) {
      playing.stalled = 0;
      return packet;
    }
    if (incoming?.id === track.source_id && playing.stalled++ < MAX_STALL_PACKETS) return SILENCE;
    broken = audio.empty;
  } catch (error) {
    console.error(`[station] cannot play ${track.source_id}:`, error);
    broken = true;
  }
  if (broken && cached.has(track.source_id)) deleteSong(track.source_id);
  skip();
  return null;
}

/** With nothing requested, plays cached songs in a shuffled order. */
function startRotation(): boolean {
  if (rotation.length === 0) {
    rotation = [...cached];
    for (let i = rotation.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rotation[i], rotation[j]] = [rotation[j]!, rotation[i]!];
    }
  }
  for (let id = rotation.pop(); id; id = rotation.pop()) {
    const track = cached.has(id) && !isBlacklisted(id) && getTrack(id);
    if (track && start(track, false)) return true;
  }
  return false;
}
