import { createWorker } from "mediasoup";
import type { WebRtcTransport } from "mediasoup/types";
import { ANNOUNCED_IP, LISTEN_IP, RTC_MAX_PORT, RTC_MIN_PORT } from "./config";
import { opusSamples } from "./webm";

const PAYLOAD_TYPE = 100;
const SSRC = 11111111;

const worker = await createWorker({ logLevel: "warn" });
worker.on("died", (error) => {
  console.error("[mediasoup] worker died", error);
  process.exit(1); // the supervisor starts a fresh server
});

const router = await worker.createRouter({
  mediaCodecs: [{ kind: "audio", mimeType: "audio/opus", clockRate: 48000, channels: 2, preferredPayloadType: PAYLOAD_TYPE }],
});
const input = await router.createDirectTransport();
// The one stream every listener hears. It stays open for as long as the server runs.
const producer = await input.produce({
  kind: "audio",
  rtpParameters: {
    codecs: [{ mimeType: "audio/opus", clockRate: 48000, channels: 2, payloadType: PAYLOAD_TYPE, parameters: { "sprop-stereo": 1 } }],
    encodings: [{ ssrc: SSRC }],
  },
});

export const rtpCapabilities = router.rtpCapabilities;
export const producerId = producer.id;

/** Sends packets in real time, forever. Each one is due when the previous one ends. */
export function startStream(nextPacket: () => Uint8Array): void {
  let sequence = 0, timestamp = 0, due = performance.now();
  const tick = () => {
    const now = performance.now();
    if (now - due > 1000) due = now; // the machine slept; don't send a burst
    while (due <= now) {
      const opus = nextPacket();
      const rtp = Buffer.allocUnsafe(12 + opus.length);
      rtp[0] = 0x80;
      rtp[1] = PAYLOAD_TYPE;
      rtp.writeUInt16BE(sequence, 2);
      rtp.writeUInt32BE(timestamp, 4);
      rtp.writeUInt32BE(SSRC, 8);
      rtp.set(opus, 12);
      producer.send(rtp);
      const samples = opusSamples(opus);
      sequence = (sequence + 1) & 0xffff;
      timestamp = (timestamp + samples) >>> 0;
      due += samples / 48;
    }
    setTimeout(tick, Math.max(0, due - performance.now()));
  };
  tick();
}

export function createListenerTransport(): Promise<WebRtcTransport> {
  return router.createWebRtcTransport({
    listenInfos: [{
      protocol: "udp", ip: LISTEN_IP, announcedAddress: ANNOUNCED_IP,
      portRange: { min: RTC_MIN_PORT, max: RTC_MAX_PORT },
    }],
  });
}
