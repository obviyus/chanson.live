import { mkdirSync } from "node:fs";
import { Database } from "bun:sqlite";
import { DATA_DIR } from "./config";

export interface Track {
  id: number;
  source_id: string;
  source_url: string;
  title: string;
  uploader: string | null;
  duration_sec: number | null;
}

export interface QueuedTrack extends Track {
  queue_id: number;
  requested_by: string | null;
}

mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(`${DATA_DIR}/chanson.sqlite`, { create: true });
db.exec(`
  PRAGMA journal_mode = WAL;

  -- file_path is no longer used: a song is cached when its file exists.
  CREATE TABLE IF NOT EXISTS tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,
    source_id TEXT NOT NULL,
    source_url TEXT NOT NULL,
    title TEXT NOT NULL,
    uploader TEXT,
    duration_sec INTEGER,
    file_path TEXT,
    create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(source, source_id)
  );
  CREATE TABLE IF NOT EXISTS queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    track_id INTEGER NOT NULL REFERENCES tracks(id),
    position INTEGER NOT NULL,
    requested_by TEXT,
    create_time DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS play_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    track_id INTEGER NOT NULL REFERENCES tracks(id),
    requested_by TEXT,
    source TEXT NOT NULL,
    create_time DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS blacklist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,
    source_id TEXT NOT NULL,
    source_url TEXT,
    reason TEXT,
    create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(source, source_id)
  );
`);

const TRACK = "t.id, t.source_id, t.source_url, t.title, t.uploader, t.duration_sec";

export function getTrack(sourceId: string): Track | null {
  return db.query<Track, [string]>(`SELECT ${TRACK} FROM tracks t WHERE source = 'youtube' AND source_id = ?`).get(sourceId);
}

export function ensureTrack(sourceId: string, url: string): Track {
  db.query("INSERT OR IGNORE INTO tracks (source, source_id, source_url, title) VALUES ('youtube', ?, ?, 'Pending download')")
    .run(sourceId, url);
  return getTrack(sourceId)!;
}

export function describeTrack(sourceId: string, title: string, uploader: string | null, seconds: number | null): void {
  db.query("UPDATE tracks SET title = ?, uploader = ?, duration_sec = ? WHERE source = 'youtube' AND source_id = ?")
    .run(title, uploader, seconds, sourceId);
}

export function getQueue(): QueuedTrack[] {
  return db.query<QueuedTrack, []>(
    `SELECT ${TRACK}, q.id AS queue_id, q.requested_by FROM queue q JOIN tracks t ON t.id = q.track_id ORDER BY q.position, q.id`
  ).all();
}

export function addToQueue(trackId: number, requestedBy: string | null): void {
  db.query("INSERT INTO queue (track_id, position, requested_by) SELECT ?, COALESCE(MAX(position), -1) + 1, ? FROM queue")
    .run(trackId, requestedBy);
}

export function removeFromQueue(queueId: number): void {
  db.query("DELETE FROM queue WHERE id = ?").run(queueId);
}

export function removeSongFromQueue(sourceId: string): void {
  db.query("DELETE FROM queue WHERE track_id IN (SELECT id FROM tracks WHERE source = 'youtube' AND source_id = ?)").run(sourceId);
}

export function addToHistory(trackId: number, requestedBy: string | null, source: "manual" | "fallback"): void {
  db.query("INSERT INTO play_history (track_id, requested_by, source) VALUES (?, ?, ?)").run(trackId, requestedBy, source);
}

export function getBlacklist() {
  return db.query<{ source_id: string; source_url: string | null; reason: string | null; create_time: string }, []>(
    "SELECT * FROM blacklist ORDER BY create_time DESC"
  ).all();
}

export function isBlacklisted(sourceId: string): boolean {
  return db.query("SELECT 1 FROM blacklist WHERE source = 'youtube' AND source_id = ?").get(sourceId) !== null;
}

export function addToBlacklist(sourceId: string, url: string | null, reason: string | null) {
  return db.query(`
    INSERT INTO blacklist (source, source_id, source_url, reason) VALUES ('youtube', ?, ?, ?)
    ON CONFLICT(source, source_id) DO UPDATE SET source_url = excluded.source_url, reason = excluded.reason
    RETURNING *
  `).get(sourceId, url, reason);
}

export function removeFromBlacklist(sourceId: string): void {
  db.query("DELETE FROM blacklist WHERE source = 'youtube' AND source_id = ?").run(sourceId);
}
