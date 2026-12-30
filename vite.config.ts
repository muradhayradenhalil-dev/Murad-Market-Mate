// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { workflowsPlugin } from "@lovable.dev/workflows-sdk/vite";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";
import { liveVoiceDev } from "./live-vite-plugin";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    plugins: [workflowsPlugin(), liveVoiceDev(), VitePWA({
      // Registered only by src/lib/app-worker.ts; it lets the published app open without internet.
      injectRegister: null, registerType: "autoUpdate", manifest: false, outDir: "dist/client", filename: "sw.js", devOptions: { enabled: false },
      workbox: {
        globPatterns: ["**/*.{js,css,woff2}", "icon-*.png", "favicon.png"], globIgnores: ["firebase-messaging-sw.js", "sw.js", "workbox-*.js"],
        maximumFileSizeToCacheInBytes: 3_000_000, navigateFallback: null, cleanupOutdatedCaches: true, clientsClaim: true, skipWaiting: true,
        importScripts: ["/firebase-messaging-sw.js"],
        runtimeCaching: [{ urlPattern: ({ request, url, sameOrigin }) => sameOrigin && request.mode === "navigate" && !url.pathname.startsWith("/~oauth") && !url.pathname.startsWith("/api/"), handler: "NetworkFirst", options: { networkTimeoutSeconds: 8 } }],
      },
    })],
    resolve: { conditions: ["module", "browser", "development|production"] },
    // Keep SSR's server conditions; Gemini explicitly selects its WebSocket-compatible web build.
    ssr: { resolve: { conditions: ["workerd", "module", "node", "development|production"] } },
  },
});
