/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Served from https://oregoncane.github.io/churrasco-meat-cost-demo/
export default defineConfig({
  base: "/churrasco-meat-cost-demo/",
  plugins: [react(), tailwindcss()],
  test: { environment: "node", include: ["src/**/*.test.{ts,tsx}"] },
});
