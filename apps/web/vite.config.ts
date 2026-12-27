import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, type Plugin } from "vite";
import { recEndpoint } from "./dev/rec-endpoint.ts";

const root = import.meta.dirname;
// public/ の外に置く：public/ は製品のビルドに丸ごと入るので、録音が公開されてしまう（N1）
const recDir = resolve(root, "rec-data");

/** public/ の開発用のもの（台詞の確認ページと一覧・声の聞き比べ）は、公開物に入れない */
const dropDevFiles = (): Plugin => ({
  name: "drop-dev-files",
  apply: "build",
  closeBundle() {
    for (const file of ["voices/index.html", "voices/manifest.json", "guide/samples"])
      rmSync(resolve(root, "dist", file), { recursive: true, force: true });
  },
});

export default defineConfig({
  // GitHub Pages のように下の階層で配るときは、BASE_PATH で指定する（tools/deploy-pages.sh）
  base: process.env.BASE_PATH ?? "/",
  plugins: [svelte(), recEndpoint(recDir), dropDevFiles()],
  // 台本（scenarios/）と各パッケージを、アプリの外の階層から読む
  server: { fs: { allow: [resolve(root, "../..")] } },
  worker: { format: "es" },
  build: { target: "es2022" },
});
