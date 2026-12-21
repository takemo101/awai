import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { isClipId } from "./src/rec.ts";

const root = import.meta.dirname;
const recDir = resolve(root, "public/rec");
const MAX_BYTES = 20 * 1024 * 1024;

/**
 * 自分の声の収録の保存先（開発サーバーだけ・127.0.0.1 だけ・端末の中だけ。録音は外へ出さない：SPEC N1）。
 * GET /__rec → 収録済みの id の一覧／POST /__rec/<id>（WAV）→ 保存／DELETE /__rec/<id> → 削除。
 * 保存先は public/rec/（git に入れない）。id は clipId の形だけ（任意のパスを書かせない）。
 */
function recEndpoint(): Plugin {
  return {
    name: "rec-endpoint",
    configureServer(server) {
      server.middlewares.use("/__rec", (req, res) => {
        const id = decodeURIComponent((req.url ?? "").replace(/^\//, "").split("?")[0] ?? "");
        if (req.method === "GET" && id === "") {
          const ids = existsSync(recDir) ? readdirSync(recDir).filter((f) => f.endsWith(".wav")).map((f) => f.slice(0, -4)).filter(isClipId) : [];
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
  root: "src/web",
  publicDir: resolve(root, "public"),
  plugins: [recEndpoint()],
  // 台本（scenarios/）と、声の認識（packages/recognition-engines）を、リポジトリの外の階層から読む
  server: { fs: { allow: [resolve(root, "../..")] } },
  worker: { format: "es" },
  build: { target: "es2022", outDir: "../../dist", emptyOutDir: true },
});
