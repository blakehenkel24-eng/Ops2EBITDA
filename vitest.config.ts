import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts", "app/**/*.test.ts", "scripts/eval-live*.test.mjs"],
  },
  resolve: {
    alias: { "@": resolve(__dirname, ".") },
  },
});
