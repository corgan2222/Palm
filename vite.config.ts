import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 5183, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  // WebView2 updates itself, so there is no old browser to cater for.
  build: { target: "esnext", chunkSizeWarningLimit: 900 },
});
