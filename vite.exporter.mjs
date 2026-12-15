import { defineConfig } from "vite";

export default defineConfig({
  publicDir:"exporter",
  build:{
    outDir:"dist/pf1-reborn-export",target:"es2022",minify:false,
    lib:{entry:"src/exchange/exporter.ts",formats:["es"],fileName:()=>"export.mjs"}
  }
});
