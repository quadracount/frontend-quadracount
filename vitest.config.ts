import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    // Cada test monta la app completa y espera respuestas del BFF falso
    testTimeout: 15_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      // main.tsx solo monta la app y types.ts solo tiene tipos
      exclude: ["src/main.tsx", "src/test/**", "src/**/*.test.{ts,tsx}", "src/**/*.d.ts", "src/lib/types.ts"],
      reporter: ["text-summary", "text"],
      thresholds: { lines: 80, statements: 80 },
    },
  },
});
