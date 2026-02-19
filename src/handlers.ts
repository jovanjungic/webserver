import * as fs from "fs/promises";
import { HTTPReq, HTTPRes, BodyReader, BufferGenerator } from "./types.js";
import { readerFromMemory, readerFromGenerator, readerFromStaticFile } from "./body-reader.js";

// This below is me learning Generators and AsyncGenerators, oops?
async function* countSheep(): BufferGenerator {
    try {
        for (let i = 0; i < 100; i++) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            yield Buffer.from(`${i}\n`);
        }
    } finally {
        console.log("cleanup!");
    }
}

export function resp404(): HTTPRes {
    return {
        code: 404,
        headers: [Buffer.from("Server: my_first_http_server")],
        body: readerFromMemory(Buffer.from("404 Not Found\n")),
    };
}

export async function serveStaticFile(path: string): Promise<HTTPRes> {
    let fp: null | fs.FileHandle = null;
    try {
        fp = await fs.open(path, "r");
        const stat = await fp.stat();
        if (!stat.isFile()) {
            await fp.close();
            return resp404();
        }
        const size = stat.size;
        const reader: BodyReader = readerFromStaticFile(fp, size);
        // fp is now owned by the reader, don't close it here
        return { code: 200, headers: [], body: reader };
    } catch (error) {
        console.info("error serving file: ", error);
        if (fp) await fp.close();
        return resp404();
    }
}

// Handle HTTP request and response
export async function handleReq(req: HTTPReq, body: BodyReader): Promise<HTTPRes> {
    let resp: BodyReader;

    const uri = req.uri.toString("utf8");
    if (uri.startsWith("/files/")) {
        // serve files from the current working directory
        // FIXME: prevent escaping by `..`
        return await serveStaticFile(uri.substr("/files/".length));
    }

    switch (req.uri.toString("latin1")) {
        case "/echo":
            resp = body;
            break;
        case "/sheep":
            resp = readerFromGenerator(countSheep());
            break;
        default:
            resp = readerFromMemory(Buffer.from("hello world.\n"));
            break;
    }

    return {
        code: 200,
        headers: [Buffer.from("Server: my_first_http_server")],
        body: resp,
    };
}
