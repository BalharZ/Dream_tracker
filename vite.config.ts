import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "fs";
import path, { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Release channel (src/lib/channel.ts): Vercel's production deploy (`main`)
// is "live", previews (`dev` branch) and local builds are "dev".
const APP_CHANNEL = process.env.VERCEL_ENV === "production" ? "live" : "dev";

// S86: /app-version.json = version of the APK in public/ (from the Android
// project), so installed apps can tell that a newer one is out.
function appVersionFile(): Plugin {
  const gradle = readFileSync(path.resolve(__dirname, "android/app/build.gradle"), "utf8");
  const android = gradle.match(/versionName "([\d.]+)"/)?.[1];
  const source = JSON.stringify({ android });
  return {
    name: "app-version-file",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "app-version.json", source });
    },
    configureServer(server) {
      server.middlewares.use("/app-version.json", (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end(source);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), appVersionFile()],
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
