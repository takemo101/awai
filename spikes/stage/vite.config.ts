import { resolve } from "node:path";
import { defineConfig } from "vite";

const root = import.meta.dirname;

export default defineConfig({
  root: "src/web",
  publicDir: resolve(root, "public"),
  // 台本（scenarios/）を、リポジトリの外の階層から読む
  server: { fs: { allow: [resolve(root, "../..")] } },
  build: { target: "es2022", outDir: "../../dist", emptyOutDir: true },
});
