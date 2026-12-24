import { closeSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { CACHE_MAX_BYTES, DOWNLOAD_DIR } from "./config";

/** About 4 s of audio: enough to start a song that is still arriving. */
const START_BYTES = 65536;

mkdirSync(DOWNLOAD_DIR, { recursive: true });
const pathOf = (id: string) => `${DOWNLOAD_DIR}/${id}.webm`;
const partOf = (id: string) => `${pathOf(id)}.part`;

const files = readdirSync(DOWNLOAD_DIR);
for (const name of files) if (name.endsWith(".part")) rmSync(`${DOWNLOAD_DIR}/${name}`);

/** Songs whose whole file is on disk. */
export const cached = new Set(files.filter((name) => /^[\w-]{11}\.webm$/.test(name)).map((name) => name.slice(0, 11)));

/** The one song being received from the downloader. */
export let incoming: { id: string; bytes: number; fd: number } | null = null;

export function beginIncoming(id: string): void {
  incoming = { id, bytes: 0, fd: openSync(partOf(id), "w") };
}

export function appendIncoming(data: Uint8Array): void {
  if (!incoming) return;
  writeSync(incoming.fd, data);
  incoming.bytes += data.length;
}

export function endIncoming(keep: boolean): void {
  if (!incoming) return;
  const { id, fd } = incoming;
  incoming = null;
  closeSync(fd);
  if (keep) {
    renameSync(partOf(id), pathOf(id));
    cached.add(id);
  } else rmSync(partOf(id));
}

/** Where to play a song from, or null while too little of it has arrived. */
export function playablePath(id: string): string | null {
  if (cached.has(id)) return pathOf(id);
  return incoming?.id === id && incoming.bytes >= START_BYTES ? partOf(id) : null;
}

export function deleteSong(id: string): void {
  cached.delete(id);
  rmSync(pathOf(id), { force: true });
}

/** Newest first. */
export function listCached(): { source_id: string; size_bytes: number; mtime_ms: number }[] {
  return [...cached].map((id) => {
    const { size, mtimeMs } = statSync(pathOf(id));
    return { source_id: id, size_bytes: size, mtime_ms: mtimeMs };
  }).sort((a, b) => b.mtime_ms - a.mtime_ms);
}

/** Deletes the oldest songs over the cache limit, except those in `keep`. */
export function pruneCache(keep: Set<string>): void {
  const songs = listCached();
  let total = songs.reduce((sum, song) => sum + song.size_bytes, 0);
  for (const song of songs.reverse()) {
    if (total <= CACHE_MAX_BYTES) return;
    if (keep.has(song.source_id)) continue;
    deleteSong(song.source_id);
    total -= song.size_bytes;
  }
}
