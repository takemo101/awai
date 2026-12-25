import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, type Plugin } from "vite";
// 設定ファイルは Node が直接読むので、依存のない 1 ファイルを、拡張子つきで取り込む
import { isClipId } from "../../packages/story/src/clip.ts";

const root = import.meta.dirname;
// public/ の外に置く：public/ は製品のビルドに丸ごと入るので、録音が公開されてしまう（N1）
const recDir = resolve(root, "rec-data");
const LOOPBACK: Record<string, true> = { "127.0.0.1": true, "::1": true, "::ffff:127.0.0.1": true };
const MAX_BYTES = 20 * 1024 * 1024;

/**
 * 自分の声の収録の保存先（開発サーバーだけ・127.0.0.1 だけ・端末の中だけ。録音は外へ出さない：SPEC N1）。
 * GET /__rec → 収録済みの id の一覧／POST /__rec/<id>（WAV）→ 保存／DELETE /__rec/<id> → 削除。
 * GET /rec/<id>.wav → 再生。保存先は rec-data/（git に入れない・ビルドに入らない）。id は clipId の形だけ（任意のパスを書かせない）。
 */
function recEndpoint(): Plugin {
  return {
    name: "rec-endpoint",
    configureServer(server) {
      server.middlewares.use("/rec", (req, res, next) => {
        const id =
          (req.url ?? "")
            .replace(/^\//, "")
            .split("?")[0]
            ?.replace(/\.wav$/, "") ?? "";
        const file = resolve(recDir, `${id}.wav`);
        if (req.method !== "GET" || !isClipId(id) || !existsSync(file)) return next();
        res.setHeader("content-type", "audio/wav");
        res.end(readFileSync(file));
      });
      server.middlewares.use("/__rec", (req, res) => {
        // この端末の、このページからだけ受ける（別のサイトのページからの書き込みを断る）
        const { origin, host } = req.headers;
        if (!LOOPBACK[req.socket.remoteAddress ?? ""] || (origin !== undefined && origin !== `http://${host}`)) {
          res.statusCode = 403;
          res.end("forbidden");
          return;
        }
        const id = decodeURIComponent((req.url ?? "").replace(/^\//, "").split("?")[0] ?? "");
        if (req.method === "GET" && id === "") {
          const ids = existsSync(recDir)
            ? readdirSync(recDir)
                .filter((f) => f.endsWith(".wav"))
                .map((f) => f.slice(0, -4))
                .filter(isClipId)
            : [];
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(ids));
          return;
        }
        if (!isClipId(id)) {
          res.statusCode = 400;
          res.end("bad id");
          return;
        }
        const file = resolve(recDir, `${id}.wav`);
        if (req.method === "DELETE") {
          rmSync(file, { force: true });
          res.end("ok");
          return;
        }
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("method not allowed");
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        req.on("data", (c: Buffer) => {
          size += c.length;
          if (size <= MAX_BYTES) chunks.push(c);
        });
        req.on("end", () => {
          if (size > MAX_BYTES) {
            res.statusCode = 413;
            res.end("too large");
            return;
          }
          mkdirSync(recDir, { recursive: true });
          writeFileSync(file, Buffer.concat(chunks));
          res.end("ok");
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [svelte(), recEndpoint()],
  // 台本（scenarios/）と各パッケージを、アプリの外の階層から読む
  server: { fs: { allow: [resolve(root, "../..")] } },
  worker: { format: "es" },
  build: { target: "es2022" },
});
