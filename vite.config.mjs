import { defineConfig } from "vite";

export default defineConfig({
  build: {
    outDir: "dist/pf1-reborn",
    target: "es2022",
    // Foundry uses sheet class names in saved sheet identifiers.
    minify: false,
    lib: { entry: "src/main.ts", formats: ["es"], fileName: () => "main.mjs" }
  }
});
