import { defineConfig } from "vitest/config";

// 計測用（合否に使わない）。標準の `pnpm test` には含めない。
export default defineConfig({
  test: { include: ["packages/**/bench/**/*.bench.ts"], environment: "node" },
});
