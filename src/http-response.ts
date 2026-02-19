import { HTTPRes, TCPConn } from "./types.js";
import { soWrite } from "./tcp.js";

// Convert HTTP status code to reason phrase
function getStatusText(code: number): string {
    switch (code) {
        case 200:
            return "OK";
        case 400:
            return "Bad Request";
        case 413:
            return "Payload Too Large";
        case 501:
            return "Not Implemented";
        default:
            return "Unknown";
    }
}

// Encode HTTP response headers to buffer
function encodeHTTPResp(resp: HTTPRes): Buffer {
    const statusLine = `HTTP/1.1 ${resp.code} ${getStatusText(resp.code)}\r\n`;
    const statusBuffer = Buffer.from(statusLine, "utf8");

    const parts: Buffer[] = [statusBuffer];
    parts.push(...resp.headers);

    for (let i = 1; i < parts.length; i++) {
        parts[i] = Buffer.concat([parts[i], Buffer.from("\r\n")]);
    }
    parts.push(Buffer.from("\r\n"));

    return Buffer.concat(parts);
}

// Write complete HTTP response
export async function writeHTTPResp(conn: TCPConn, resp: HTTPRes): Promise<void> {
    const isChunked = resp.body.length < 0;
    if (isChunked) {
        resp.headers.push(Buffer.from("Transfer-Encoding: chunked"));
    } else {
        resp.headers.push(Buffer.from(`Content-Length: ${resp.body.length}`));
    }

    await soWrite(conn, encodeHTTPResp(resp));

    const crlf = Buffer.from("\r\n");
    for (let last = false; !last; ) {
        let data = await resp.body.read();
        last = data.length === 0; // has it ended?
        if (isChunked && !last) {
            data = Buffer.concat([
                Buffer.from(data.length.toString(16)),
                crlf,
                data,
                crlf,
            ]);
        }
        if (data.length) {
            await soWrite(conn, data);
        }
        if (isChunked && last) {
            // write terminating chunk
            await soWrite(conn, Buffer.from("0\r\n\r\n"));
        }
    }
    await resp.body.close?.();
}
