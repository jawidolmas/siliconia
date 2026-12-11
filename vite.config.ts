import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build` -> dist/index.html is fully self-contained and opens by double-click.
// `npm run dev`   -> normal dev server with hot reload.
// Tests read stylesheets as raw text (src/tokens.test.ts), so Vitest must not blank them out.
export default defineConfig({ base: "./", plugins: [react(), viteSingleFile()], test: { css: { include: [/\.css(\?.*)?$/] } } });
