import { build } from "vite";
await build({
  logLevel: "warn",
  configFile: false,
  build: {
    ssr: "server/index.ts",
    outDir: "dist/server",
    target: "node20",
    minify: false,
    rollupOptions: {
      output: { format: "esm", entryFileNames: "index.js" },
    },
  },
});
console.log("server bundle written to dist/server/index.js");
