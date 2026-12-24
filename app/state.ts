export interface Track {
  id: number;
  source_id: string;
  source_url: string;
  title: string;
  uploader: string | null;
  /** Unknown until the downloader has looked the song up. */
  duration_sec: number | null;
}

export interface QueuedTrack extends Track {
  queue_id: number;
  requested_by: string | null;
}

/** Everything the page shows. Sent whole on arrival, then only the parts that change. */
export interface State {
  listeners: number;
  track: Track | null;
  /** Seconds of the current track already played. */
  elapsed: number;
  queue: QueuedTrack[];
  /** Whether new songs can be downloaded. */
  ready: boolean;
}

/** `offer` is a WebRTC session description; `failed` is a requested song that could not be downloaded. */
export type ServerMessage = Partial<State> & { offer?: string; failed?: { id: string; reason: string } };
/** `answer` is the browser's certificate fingerprint. */
export type ClientMessage = { answer?: string; play?: boolean };
