import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const root = import.meta.dirname;

/** 描画の結果（WAV・JSON）を、ページから、out/ に保存する（開発用。`POST /__save/<name>`）。 */
function saveEndpoint(): Plugin {
  return {
    name: "save-endpoint",
    configureServer(server) {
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
          const file = resolve(root, "out", name);
          mkdirSync(dirname(file), { recursive: true });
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
  plugins: [saveEndpoint()],
  server: { fs: { allow: ["../.."] } },
  build: { target: "es2022", outDir: "../../dist", emptyOutDir: true },
});
