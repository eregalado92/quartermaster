import { config } from "dotenv";
import { defineConfig } from "vitest/config";

config({
  path: ".env.test",
  quiet: true,
});

export default defineConfig({
  test: {
    globalSetup: "./tests/global-setup.ts",
    fileParallelism: false,
    testTimeout: 15_000,
  },
});
