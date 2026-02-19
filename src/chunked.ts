import { TCPConn, DynBuff, BufferGenerator } from "./types.js";
import { bufPush, bufPop } from "./buffer.js";
import { soRead } from "./tcp.js";

export async function bufExpectMore(
    conn: TCPConn,
    buf: DynBuff,
    context: string
): Promise<void> {
    const data = await soRead(conn);
    if (data.length === 0) {
        throw new Error(`Unexpected EOF while reading ${context}`);
    }
    bufPush(buf, data);
}

export function findCRLF(buffer: Buffer, start: number, length: number): number {
    const end = start + length;
    for (let i = start; i + 1 < end; i++) {
        if (buffer[i] === 13 && buffer[i + 1] === 10) {
            // 13 = '\r', 10 = '\n'
            return i - start;
        }
    }
    return -1;
}

export async function* readChunks(conn: TCPConn, buf: DynBuff): BufferGenerator {
    console.log("Starting chunked read");
    for (let last = false; !last; ) {
        console.log("Looking for chunk size, buffer length:", buf.length);
        console.log(
            "Raw buffer:",
            buf.data.subarray(0, buf.length).toString("hex")
        );

        const idx = findCRLF(buf.data, buf.start, buf.length);
        console.log("Found CRLF at index:", idx);
        if (idx < 0) {
            console.log("Need more data for chunk size");
            await bufExpectMore(conn, buf, "chunk size");
            continue;
        }

        const sizeLine = buf.data
            .subarray(buf.start, buf.start + idx)
            .toString("latin1");
        let remain = parseInt(sizeLine, 16);
        console.log("Chunk size line:", JSON.stringify(sizeLine), "->", remain);

        // Consume the size line + \r\n
        bufPop(buf, idx + 2);
        console.log(
            "After consuming size line, buffer:",
            buf.data.subarray(buf.start, buf.start + buf.length).toString()
        );

        // Check if this is the end chunk (size 0)
        if (remain === 0) {
            console.log("Found end chunk");
            last = true;
            break;
        }

        console.log("Reading chunk data, remaining:", remain);

        // Read the chunk data (skip the inline size)
        while (remain > 0) {
            if (buf.length === 0) {
                console.log("Need more chunk data");
                await bufExpectMore(conn, buf, "chunk data");
            }

            const consume = Math.min(remain, buf.length);
            const data = Buffer.from(
                buf.data.subarray(buf.start, buf.start + consume)
            );
            bufPop(buf, consume);
            remain -= consume;
            console.log(
                "Yielding chunk data:",
                JSON.stringify(data.toString())
            );
            yield data;
        }

        // Consume the \r\n after the chunk data
        if (buf.length < 2) {
            console.log("Need more data for chunk terminator");
            await bufExpectMore(conn, buf, "chunk terminator");
        }
        bufPop(buf, 2);
        console.log("Consumed chunk terminator");
    }
    console.log("Finished chunked read");
}
