import { resolve } from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";
import { recEndpoint } from "./dev/rec-endpoint.ts";

const root = import.meta.dirname;
// public/ の外に置く：public/ は製品のビルドに丸ごと入るので、録音が公開されてしまう（N1）
const recDir = resolve(root, "rec-data");

export default defineConfig({
  plugins: [svelte(), recEndpoint(recDir)],
  // 台本（scenarios/）と各パッケージを、アプリの外の階層から読む
  server: { fs: { allow: [resolve(root, "../..")] } },
  worker: { format: "es" },
  // chibi-runtime は、wasm を `new URL(.., import.meta.url)` で読む。事前の束ねから外す
  optimizeDeps: { exclude: ["chibi-runtime"] },
  build: { target: "es2022" },
});
