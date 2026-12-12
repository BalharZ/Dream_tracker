import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path, { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Release channel (src/lib/channel.ts): Vercel's production deploy (`main`)
// is "live", previews (`dev` branch) and local builds are "dev".
const APP_CHANNEL = process.env.VERCEL_ENV === "production" ? "live" : "dev";

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_CHANNEL__: JSON.stringify(APP_CHANNEL),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@shared": path.resolve(__dirname, "shared"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
