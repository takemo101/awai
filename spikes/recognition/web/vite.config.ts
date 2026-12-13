import { defineConfig } from "vite";

export default defineConfig({
  // commands.json は spike ルート（../commands.json）にあり、Python 評価と共有する
  server: { fs: { allow: [".."] } },
  build: { target: "es2022" },
});
