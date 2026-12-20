import { createReadStream, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const root = import.meta.dirname;

/** 結果（JSON・WAV）を、ページから out/ に保存する（開発用。`POST /__save/<name>`。平らな名前だけ）。 */
function saveEndpoint(): Plugin {
  return {
    name: "save-endpoint",
    configureServer(server) {
      // 書き出した WAV を、聞き比べのページから読む（`GET /__out/<name>`）
      server.middlewares.use("/__out", (req, res) => {
        const name = decodeURIComponent((req.url ?? "").replace(/^\//, ""));
        const file = resolve(root, "out", name);
        if (!/^[\w.-]+$/.test(name) || !existsSync(file)) {
          res.statusCode = 404;
          res.end("not found");
          return;
        }
        createReadStream(file).pipe(res);
      });
      server.middlewares.use("/__save", (req, res) => {
        const name = decodeURIComponent((req.url ?? "").replace(/^\//, ""));
        if (req.method !== "POST" || !/^[\w.-]+$/.test(name)) {
          res.statusCode = 400;
          res.end("bad request");
          return;
        }
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => {
          mkdirSync(resolve(root, "out"), { recursive: true });
          writeFileSync(resolve(root, "out", name), Buffer.concat(chunks));
          res.end("ok");
        });
      });
    },
  };
}

export default defineConfig({
  root: "src/web",
  publicDir: resolve(root, "public"),
  plugins: [saveEndpoint()],
  // chibi-runtime は、wasm を `new URL(.., import.meta.url)` で読む。事前の束ねから外す
  optimizeDeps: { exclude: ["chibi-runtime"] },
  worker: { format: "es" },
  server: { fs: { allow: ["../.."] } },
  build: { target: "es2022", outDir: "../../dist", emptyOutDir: true },
});
