import type { ServerWebSocket } from "bun";
import type { WebRtcTransport } from "mediasoup/types";
import type { ClientMessage, ServerMessage, State } from "../state";
import { openStream, type Stream } from "./mediasoup";

export interface ListenerData {
  role: "listener";
  playing: boolean;
  stream?: Stream;
}
type Listener = ServerWebSocket<ListenerData>;

const visitors = new Set<Listener>();
let listening = 0;

export const listenerCount = () => listening;

export function broadcast(message: ServerMessage): void {
  const text = JSON.stringify(message);
  for (const ws of visitors) ws.send(text);
}

function countListeners(): void {
  const now = [...visitors].filter((ws) => ws.data.playing).length;
  if (now === listening) return;
  listening = now;
  broadcast({ listeners: listening });
}

/**
 * Sets up the audio connection as soon as the page opens, but sends no audio until Play is
 * pressed. Pressing it then costs one message, and a visitor who only looks uses no data.
 */
export async function openListener(ws: Listener, state: State): Promise<void> {
  visitors.add(ws);
  ws.send(JSON.stringify(state satisfies ServerMessage));
  const stream = await openStream();
  if (!visitors.has(ws)) return stream.transport.close(); // left while we were waiting
  ws.data.stream = stream;
  if (ws.data.playing) await stream.consumer.resume();
  ws.send(JSON.stringify({ offer: stream.offer } satisfies ServerMessage));
}

export function closeListener(ws: Listener): void {
  visitors.delete(ws);
  ws.data.stream?.transport.close();
  countListeners();
}

export async function onListenerMessage(ws: Listener, text: string): Promise<void> {
  const { answer, play } = JSON.parse(text) as ClientMessage;
  const { stream } = ws.data;
  if (answer) await connect(stream?.transport, answer);
  if (play !== undefined) {
    ws.data.playing = play;
    countListeners();
    if (play) await stream?.consumer.resume();
    else await stream?.consumer.pause();
  }
}

async function connect(transport: WebRtcTransport | undefined, value: string): Promise<void> {
  await transport?.connect({ dtlsParameters: { role: "server", fingerprints: [{ algorithm: "sha-256", value }] } });
}
