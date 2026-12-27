import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // spikes/ は使い捨て。標準の入口には含めない
    include: ["packages/**/test/**/*.test.ts", "apps/**/test/**/*.test.ts", "tools/test/**/*.test.ts"],
    environment: "node",
  },
});
