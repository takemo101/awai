import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, type Plugin } from "vite";
import { recEndpoint } from "./dev/rec-endpoint.ts";

const root = import.meta.dirname;
// public/ の外に置く：public/ は製品のビルドに丸ごと入るので、録音が公開されてしまう（N1）
const recDir = resolve(root, "rec-data");

/** public/ の開発用のもの（台詞の確認ページと、その一覧）は、公開物に入れない */
const dropDevFiles = (): Plugin => ({
  name: "drop-dev-files",
  apply: "build",
  closeBundle() {
    for (const file of ["voices/index.html", "voices/manifest.json"])
      rmSync(resolve(root, "dist", file), { force: true });
  },
});

export default defineConfig({
  plugins: [svelte(), recEndpoint(recDir), dropDevFiles()],
  // 台本（scenarios/）と各パッケージを、アプリの外の階層から読む
  server: { fs: { allow: [resolve(root, "../..")] } },
  worker: { format: "es" },
  // chibi-runtime は、wasm を `new URL(.., import.meta.url)` で読む。事前の束ねから外す
  optimizeDeps: { exclude: ["chibi-runtime"] },
  build: { target: "es2022" },
});
