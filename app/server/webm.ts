import { closeSync, openSync, readSync } from "node:fs";

// Elements to step into; everything else is either an audio block or skipped.
const SEGMENT = 0x18538067, CLUSTER = 0x1f43b675, BLOCK_GROUP = 0xa0;
const BLOCK = 0xa1, SIMPLE_BLOCK = 0xa3;

/** Reads the original Opus packets out of a WebM file, which may still be growing. */
export class OpusFile {
  private readonly fd: number;
  private readonly chunk = new Uint8Array(65536);
  private offset = 0;
  private rest = new Uint8Array(0);
  private packets: Uint8Array[] = [];
  empty = true;

  constructor(path: string) {
    this.fd = openSync(path, "r");
  }

  /** The next packet, or null when there is nothing more in the file right now. */
  next(): Uint8Array | null {
    while (this.packets.length === 0) {
      const n = readSync(this.fd, this.chunk, 0, this.chunk.length, this.offset);
      if (n === 0) return null;
      this.offset += n;
      this.parse(this.chunk.subarray(0, n));
    }
    this.empty = false;
    return this.packets.shift()!;
  }

  close(): void {
    closeSync(this.fd);
  }

  private parse(chunk: Uint8Array): void {
    const b = new Uint8Array(this.rest.length + chunk.length);
    b.set(this.rest);
    b.set(chunk, this.rest.length);
    let i = 0;
    while (i < b.length) {
      const idLength = Math.clz32(b[i]!) - 23;
      if (idLength > 4) throw new Error("not a WebM file");
      if (i + idLength >= b.length) break;
      const sizeLength = Math.clz32(b[i + idLength]!) - 23;
      if (sizeLength > 8) throw new Error("not a WebM file");
      const body = i + idLength + sizeLength;
      if (body > b.length) break;

      let id = 0;
      for (let k = i; k < i + idLength; k++) id = id * 256 + b[k]!;
      if (id === SEGMENT || id === CLUSTER || id === BLOCK_GROUP) {
        i = body;
        continue;
      }
      let size = b[i + idLength]! & (0xff >> sizeLength);
      for (let k = i + idLength + 1; k < body; k++) size = size * 256 + b[k]!;
      if (body + size > b.length) break;
      if (id === BLOCK || id === SIMPLE_BLOCK) {
        // Track number (1 byte), time (2), flags (1), then the packet.
        if (b[body + 3]! & 0x06) throw new Error("laced WebM is not supported");
        this.packets.push(b.subarray(body + 4, body + size));
      }
      i = body + size;
    }
    this.rest = b.slice(i);
  }
}

/** Packet length in 48 kHz samples, from its first byte (RFC 6716, section 3.1). */
export function opusSamples(packet: Uint8Array): number {
  const config = packet[0]! >> 3;
  const count = packet[0]! & 3;
  const frame = config < 12 ? [480, 960, 1920, 2880][config & 3]!
    : config < 16 ? [480, 960][config & 1]!
    : [120, 240, 480, 960][config & 3]!;
  return frame * (count === 0 ? 1 : count === 3 ? packet[1]! & 0x3f : 2);
}
