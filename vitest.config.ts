import { defineConfig } from "vitest/config";

process.env.TZ = "Europe/Zurich";

export default defineConfig({
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
