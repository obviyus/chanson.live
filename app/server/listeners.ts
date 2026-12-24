import type { ServerWebSocket } from "bun";
import type { DtlsParameters, RtpCapabilities, WebRtcTransport } from "mediasoup/types";
import { createListenerTransport, producerId, rtpCapabilities } from "./mediasoup";

export interface ListenerData {
  role: "listener";
  transport?: WebRtcTransport;
}
type Listener = ServerWebSocket<ListenerData>;

type Message =
  | { type: "get_rtp_capabilities" }
  | { type: "create_transport" }
  | { type: "connect_transport"; dtlsParameters: DtlsParameters }
  | { type: "consume"; rtpCapabilities: RtpCapabilities };

const listeners = new Set<Listener>();
const send = (ws: Listener, message: object) => ws.send(JSON.stringify(message));

export function broadcast(message: object): void {
  const text = JSON.stringify(message);
  for (const ws of listeners) ws.send(text);
}

/** `state` is what the page needs to draw itself; later changes are broadcast. */
export function openListener(ws: Listener, state: object[]): void {
  listeners.add(ws);
  broadcast({ type: "client_count", count: listeners.size });
  for (const message of state) send(ws, message);
}

export function closeListener(ws: Listener): void {
  listeners.delete(ws);
  ws.data.transport?.close();
  broadcast({ type: "client_count", count: listeners.size });
}

export async function onListenerMessage(ws: Listener, text: string): Promise<void> {
  try {
    await handle(ws, JSON.parse(text) as Message);
  } catch (error) {
    console.error("[listener]", error);
    send(ws, { type: "error", message: "Could not connect to the stream" });
  }
}

async function handle(ws: Listener, message: Message): Promise<void> {
  const { transport } = ws.data;
  switch (message.type) {
    case "get_rtp_capabilities":
      send(ws, { type: "rtp_capabilities", capabilities: rtpCapabilities });
      return;
    case "create_transport": {
      transport?.close();
      const created = await createListenerTransport();
      if (!listeners.has(ws)) return created.close(); // left while we were waiting
      ws.data.transport = created;
      const { id, iceParameters, iceCandidates, dtlsParameters } = created;
      send(ws, { type: "transport_created", params: { id, iceParameters, iceCandidates, dtlsParameters } });
      return;
    }
    case "connect_transport":
      if (!transport) throw new Error("connect_transport before create_transport");
      await transport.connect({ dtlsParameters: message.dtlsParameters });
      send(ws, { type: "transport_connected" });
      return;
    case "consume": {
      if (!transport) throw new Error("consume before create_transport");
      const { id, rtpParameters } = await transport.consume({ producerId, rtpCapabilities: message.rtpCapabilities });
      send(ws, { type: "consumed", params: { id, producerId, rtpParameters } });
      return;
    }
  }
}
