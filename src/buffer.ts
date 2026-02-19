import { DynBuff } from "./types.js";

export const kMaxHeaderLen = 1024 * 8; // 8KB max header size

// Add data to dynamic buffer
export function bufPush(buf: DynBuff, data: Buffer): void {
    const availableSpace = buf.data.length - (buf.start + buf.length);
    if (availableSpace < data.length) {
        const newLen = buf.length + data.length;
        let cap = Math.max(buf.data.length, 32);
        while (cap < newLen) {
            cap *= 2;
        }
        const grown = Buffer.allocUnsafe(cap);
        buf.data.copy(grown, 0, buf.start, buf.start + buf.length);
        buf.data = grown;
        buf.start = 0;
    }
    data.copy(buf.data, buf.start + buf.length);
    buf.length += data.length;
}

// Remove consumed data from buffer
export function bufPop(buf: DynBuff, len: number): void {
    buf.start += len;
    buf.length -= len;
    if (buf.start > buf.data.length / 2) {
        buf.data.copyWithin(0, buf.start, buf.start + buf.length);
        buf.start = 0;
    }
}
