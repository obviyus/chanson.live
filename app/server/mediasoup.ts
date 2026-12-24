import { createWorker } from "mediasoup";
import type { Consumer, RtpCodecCapability, WebRtcTransport } from "mediasoup/types";
import { ANNOUNCED_IP, LISTEN_IP, RTC_MAX_PORT, RTC_MIN_PORT } from "./config";
import { opusSamples } from "./webm";

const PAYLOAD_TYPE = 100;
const SSRC = 11111111;

const worker = await createWorker({ logLevel: "warn" });
worker.on("died", (error) => {
  console.error("[mediasoup] worker died", error);
  process.exit(1); // the supervisor starts a fresh server
});

const OPUS: RtpCodecCapability = {
  kind: "audio", mimeType: "audio/opus", clockRate: 48000, channels: 2, preferredPayloadType: PAYLOAD_TYPE,
  rtcpFeedback: [{ type: "nack" }], // browsers ask again for packets lost on the way
};
const router = await worker.createRouter({ mediaCodecs: [OPUS] });
const input = await router.createDirectTransport();
// The one stream every listener hears. It stays open for as long as the server runs.
const producer = await input.produce({
  kind: "audio",
  rtpParameters: {
    codecs: [{ mimeType: "audio/opus", clockRate: 48000, channels: 2, payloadType: PAYLOAD_TYPE }],
    encodings: [{ ssrc: SSRC }],
  },
});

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

export interface Stream {
  transport: WebRtcTransport;
  consumer: Consumer;
  /** The session description the browser answers. */
  offer: string;
}

/**
 * One listener's connection. It starts paused. The server opens the encryption handshake
 * ("setup:active"): a browser would start before its fingerprint got here, be ignored, and
 * lose a second or more waiting to try again.
 */
export async function openStream(): Promise<Stream> {
  const transport = await router.createWebRtcTransport({
    listenInfos: [{
      protocol: "udp", ip: LISTEN_IP, announcedAddress: ANNOUNCED_IP,
      portRange: { min: RTC_MIN_PORT, max: RTC_MAX_PORT },
    }],
  });
  const consumer = await transport.consume({ producerId: producer.id, paused: true, rtpCapabilities: { codecs: [OPUS] } });
  const { iceParameters, iceCandidates, dtlsParameters } = transport;
  const fingerprint = dtlsParameters.fingerprints.find(({ algorithm }) => algorithm === "sha-256")!.value;
  const offer = [
    "v=0", "o=- 1 1 IN IP4 0.0.0.0", "s=-", "t=0 0",
    "a=ice-lite", "a=group:BUNDLE 0", "a=msid-semantic: WMS *",
    `m=audio 7 UDP/TLS/RTP/SAVPF ${PAYLOAD_TYPE}`, "c=IN IP4 0.0.0.0",
    "a=mid:0", "a=sendonly", "a=rtcp-mux",
    `a=ice-ufrag:${iceParameters.usernameFragment}`, `a=ice-pwd:${iceParameters.password}`,
    `a=fingerprint:sha-256 ${fingerprint}`, "a=setup:active",
    `a=rtpmap:${PAYLOAD_TYPE} opus/48000/2`, `a=fmtp:${PAYLOAD_TYPE} stereo=1;sprop-stereo=1`, `a=rtcp-fb:${PAYLOAD_TYPE} nack`,
    "a=msid:radio radio", `a=ssrc:${consumer.rtpParameters.encodings![0]!.ssrc} cname:radio`,
    ...iceCandidates.map((c) => `a=candidate:${c.foundation} 1 udp ${c.priority} ${c.address} ${c.port} typ host`),
    "a=end-of-candidates", "",
  ].join("\r\n");
  return { transport, consumer, offer };
}
