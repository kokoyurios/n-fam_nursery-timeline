import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // Relative base so the built site works from a GitHub Pages project URL
  // like https://<user>.github.io/<repo>/ without any extra config.
  base: "/n-fam_nursery-timeline/",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"],
      manifest: {
        name: "保育園送迎タイムライン",
        short_name: "送迎タイムライン",
        description: "夫婦で今日の送り・迎え担当を一目で決めるためのアプリ",
        theme_color: "#1B1D22",
        background_color: "#F6F5F2",
        display: "standalone",
        orientation: "portrait",
        start_url: "./",
        scope: "./",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ]
      },
      workbox: {
        // cache the app shell so it opens instantly / works offline for today's data
        globPatterns: ["**/*.{js,css,html,png,svg,ico}"]
      }
    })
  ]
});
