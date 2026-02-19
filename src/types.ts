import * as net from "net";

// Custom HTTP error class
export class HTTPError extends Error {
    code: number;
    constructor(code: number, message: string) {
        super(message);
        this.code = code;
        this.name = "HTTPError";
    }
}

// HTTP request structure
export interface HTTPReq {
    method: string;
    uri: Buffer;
    version: string;
    headers: Buffer[];
}

// HTTP response structure
export interface HTTPRes {
    code: number;
    headers: Buffer[];
    body: BodyReader;
}

// Streaming body reader interface
export interface BodyReader {
    length: number;
    read: () => Promise<Buffer>;
    close?: () => Promise<void>;
}

// TCP connection wrapper with async read support
export interface TCPConn {
    socket: net.Socket;
    err: null | Error;
    ended: boolean;
    reader: null | {
        resolve: (value: Buffer) => void;
        reject: (reason: Error) => void;
    };
}

// Dynamic buffer
export interface DynBuff {
    data: Buffer;
    start: number;
    length: number;
}

// Buffer generator type (for async generators)
export type BufferGenerator = AsyncGenerator<Buffer, void, void>;

// File system interfaces
export interface FileReadResult {
    bytesRead: number;
    buffer: Buffer;
}

// File read options
export interface FileReadOptions {
    buffer?: Buffer;
    offset?: number | null;
    length?: number | null;
    position?: number | null;
}

// File system stats
export interface Stats {
    isFile(): boolean;
    isDirectory(): boolean;
    size: number;
}

// File handle
export interface FileHandle {
    read(options?: FileReadOptions): Promise<FileReadResult>;
    close(): Promise<void>;
    stat(): Promise<Stats>;
}
