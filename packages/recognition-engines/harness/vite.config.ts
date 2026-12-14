import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const here = dirname(fileURLToPath(import.meta.url));

/** `POST /__save/<name>` を `harness/out/<name>` に書く（headless 実行の結果の受け取り）。 */
function saveResults(): Plugin {
  return {
    name: "save-results",
    configureServer(server) {
      server.middlewares.use("/__save", (req, res) => {
        const name = (req.url ?? "").replace(/^\//, "");
        if (req.method !== "POST" || !/^[\w.-]+$/.test(name)) {
          res.statusCode = 400;
          res.end();
          return;
        }
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => {
          mkdirSync(resolve(here, "out"), { recursive: true });
          writeFileSync(resolve(here, "out", name), Buffer.concat(chunks));
          res.end("ok");
        });
      });
    },
  };
}

export default defineConfig({
  root: here,
  // モデル・wasm・合成クリップは、`assets/` に置く（git 管理外。README の手順）
  publicDir: resolve(here, "assets"),
  server: { fs: { allow: [resolve(here, "../../..")] } },
  plugins: [saveResults()],
});
