import { defineConfig } from "vite";
export default defineConfig({ root: "src/web", server: { fs: { allow: ["../.."] } }, build: { target: "es2022", outDir: "../../dist", emptyOutDir: true } });
