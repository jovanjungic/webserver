import * as net from "net";
import { TCPConn, DynBuff, HTTPError, HTTPReq } from "./types.js";
import { bufPush } from "./buffer.js";
import { soInit, soRead, soAccept, soListen } from "./tcp.js";
import { cutMessage } from "./http-parse.js";
import { readerFromReq, readerFromMemory } from "./body-reader.js";
import { handleReq } from "./handlers.js";
import { writeHTTPResp } from "./http-response.js";

// Global state
let running: boolean = true;

// Handle new TCP connection
async function newConn(socket: net.Socket): Promise<void> {
    const conn: TCPConn = soInit(socket);
    try {
        await serveClient(conn);
    } catch (exc) {
        console.error("exception: ", exc);
        if (exc instanceof HTTPError) {
            const resp = {
                code: exc.code,
                headers: [],
                body: readerFromMemory(Buffer.from(exc.message + "\n")),
            };
            try {
                await writeHTTPResp(conn, resp);
            } catch (exc) {
                // ignore
            } finally {
                await resp.body.close?.();
            }
        }
    } finally {
        socket.destroy();
    }
}

// Client serving loop
async function serveClient(conn: TCPConn): Promise<void> {
    const buf: DynBuff = { data: Buffer.alloc(0), length: 0, start: 0 };
    while (true) {
        const msg: null | HTTPReq = cutMessage(buf);
        if (!msg) {
            const data = await soRead(conn);
            bufPush(buf, data);
            if (data.length === 0 && buf.length === 0) {
                return;
            }
            if (data.length === 0) {
                throw new HTTPError(400, "Unexpected EOF.");
            }
            continue;
        }

        const reqBody = readerFromReq(conn, buf, msg);
        const res = await handleReq(msg, reqBody);
        await writeHTTPResp(conn, res);

        if (msg.version === "1.0") {
            return;
        }

        while ((await reqBody.read()).length > 0) {}
    }
}

// Creating server
let server: net.Server = net.createServer({
    pauseOnConnect: true,
    allowHalfOpen: true,
});

server.on("error", (error: Error) => {
    throw error;
});

// Safe SHUTDOWN on SIGINT
process.on("SIGINT", () => {
    running = false;
    console.log("Shutting down...");
    server.close(() => {
        console.log("Server closed.");
        process.exit(0);
    });
});

// Main server loop
async function main(): Promise<void> {
    await soListen(server, { host: "127.0.0.1", port: 1234 });
    while (running) {
        let socket: net.Socket = await soAccept(server);
        newConn(socket);
    }
}
main();
