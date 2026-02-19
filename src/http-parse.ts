import { HTTPReq, HTTPError, DynBuff } from "./types.js";
import { bufPop, kMaxHeaderLen } from "./buffer.js";

// Parse buffer into lines
function splitLines(data: Buffer): Buffer[] {
    const lines: Buffer[] = [];
    let start = 0;
    for (let i = 0; i < data.length - 1; i++) {
        if (data[i] == 13 && data[i + 1] === 10) {
            // 13 is \r and 10 is \n
            lines.push(data.subarray(start, i));
            start = i + 2;
            i++;
        }
    }
    if (start < data.length) {
        lines.push(data.subarray(start));
    }
    return lines;
}

// Parse HTTP request line - "METHOD URI VERSION"
function parseRequestLine(line: Buffer): [string, Buffer, string] {
    const str = line.toString("utf8");
    const parts = str.split(" ");
    if (parts.length !== 3) {
        throw new HTTPError(400, "Malformed request line");
    }
    const [method, uri, version] = parts;
    return [method, Buffer.from(uri), version];
}

// Validate HTTP header
function validateHeader(header: Buffer): boolean {
    if (header.length === 0) return false;
    const idx = header.indexOf(":");
    if (idx <= 0 || idx === header.length - 1) return false;
    return true;
}

// Parse complete HTTP request from buffer
export function parseHTTPReq(data: Buffer): HTTPReq {
    const lines: Buffer[] = splitLines(data);
    const [method, uri, version] = parseRequestLine(lines[0]);
    const headers: Buffer[] = [];
    for (let i = 1; i < lines.length - 1; i++) {
        const h = Buffer.from(lines[i]);
        if (!validateHeader(h)) {
            throw new HTTPError(400, "Bad header field");
        }
        headers.push(h);
    }
    console.assert(lines[lines.length - 1].length === 0);
    return {
        method: method,
        uri: uri,
        version: version,
        headers: headers,
    };
}

// Extract header value
export function fieldGet(headers: Buffer[], name: string): Buffer | null {
    const prefix = Buffer.from(name + ": ");
    for (const header of headers) {
        if (header.subarray(0, prefix.length).equals(prefix)) {
            return header.subarray(prefix.length);
        }
    }
    return null;
}

// Extract complete HTTP message from buffer
export function cutMessage(buf: DynBuff): null | HTTPReq {
    const idx = buf.data.subarray(0, buf.length).indexOf("\r\n\r\n");
    if (idx < 0) {
        if (buf.length >= kMaxHeaderLen) {
            throw new HTTPError(413, "header is too large");
        }
        return null;
    }
    const msg = parseHTTPReq(buf.data.subarray(0, idx + 4));
    bufPop(buf, idx + 4);
    return msg;
}
