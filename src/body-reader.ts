import * as fs from "fs/promises";
import { TCPConn, DynBuff, BodyReader, HTTPReq, HTTPError, BufferGenerator, FileHandle } from "./types.js";
import { bufPush, bufPop } from "./buffer.js";
import { soRead } from "./tcp.js";
import { fieldGet } from "./http-parse.js";
import { readChunks } from "./chunked.js";

// Body Reader for Content-Length
function readerFromConnLength(
    conn: TCPConn,
    buf: DynBuff,
    remain: number
): BodyReader {
    return {
        length: remain,
        read: async (): Promise<Buffer> => {
            if (remain === 0) {
                return Buffer.from(""); // done
            }
            if (buf.length === 0) {
                const data = await soRead(conn);
                bufPush(buf, data);
                if (data.length === 0) {
                    throw new Error("Unexpected EOF from HTTP body.");
                }
            }
            const consume = Math.min(buf.length, remain);
            remain -= consume;
            const data = Buffer.from(
                buf.data.subarray(buf.start, buf.start + consume)
            );
            bufPop(buf, consume);
            return data;
        },
    };
}

// Create body reader from in-memory buffer
export function readerFromMemory(data: Buffer): BodyReader {
    let done = false;
    return {
        length: data.length,
        read: async (): Promise<Buffer> => {
            if (done) {
                return Buffer.from(""); // done
            } else {
                done = true;
                return data;
            }
        },
    };
}

function readerFromConnEOF(conn: TCPConn, buf: DynBuff): BodyReader {
    let done = false;
    return {
        length: -1,
        read: async (): Promise<Buffer> => {
            if (done) {
                return Buffer.from("");
            }

            const chunks: Buffer[] = [];
            while (true) {
                if (buf.length === 0) {
                    const data = await soRead(conn);
                    if (data.length === 0) {
                        break;
                    }
                    bufPush(buf, data);
                }

                const chunk = Buffer.from(
                    buf.data.subarray(buf.start, buf.start + buf.length)
                );
                bufPop(buf, buf.length);
                chunks.push(chunk);
            }

            done = true;
            return Buffer.concat(chunks);
        },
    };
}

export function readerFromGenerator(gen: BufferGenerator): BodyReader {
    return {
        length: -1,
        read: async (): Promise<Buffer> => {
            const r = await gen.next();
            if (r.done) {
                return Buffer.from("");
            } else {
                console.assert(r.value && r.value.length > 0);
                return r.value as Buffer;
            }
        },
        close: async(): Promise<void> => {
            await gen.return();
        }
    };
}

// Create appropriate body reader
export function readerFromReq(conn: TCPConn, buf: DynBuff, req: HTTPReq): BodyReader {
    let bodyLen = -1;
    const contentLen = fieldGet(req.headers, "Content-Length");
    if (contentLen) {
        bodyLen = parseInt(contentLen.toString("latin1"), 10);
        if (isNaN(bodyLen)) {
            throw new HTTPError(400, "bad Content-Length");
        }
    }
    const bodyAllowed = !(req.method === "GET" || req.method === "HEAD");
    const chunked =
        fieldGet(req.headers, "Transfer-Encoding")?.equals(
            Buffer.from("chunked")
        ) || false;
    if (!bodyAllowed && (bodyLen > 0 || chunked)) {
        throw new HTTPError(400, "HTTP body not allowed.");
    }
    if (bodyLen >= 0) {
        //"Content-Length" is present
        return readerFromConnLength(conn, buf, bodyLen);
    } else if (chunked) {
        // Chunked
        return readerFromGenerator(readChunks(conn, buf));
    } else {
        // read the rest of the connection (mostly for legacy HTTP/1.0 clients)
        return readerFromConnEOF(conn, buf);
    }
}

export function readerFromStaticFile(fp: fs.FileHandle, size: number): BodyReader {
    const buf = Buffer.allocUnsafe(65536);
    let got = 0;
    return {
        length: size,
        read: async (): Promise<Buffer> => {
            const r: fs.FileReadResult<Buffer> = await fp.read({buffer: buf});
            got += r.bytesRead;
            if (got > size || (got < size && r.bytesRead === 0)) {
                throw new Error("file size changed, abandon it.");
            }
            // Copy the data to ensure it's stable
            return Buffer.from(r.buffer.subarray(0, r.bytesRead));
        },
        close: async () => await fp.close(),
    };
}
