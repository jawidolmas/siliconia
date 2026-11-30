import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build` -> dist/index.html is fully self-contained and opens by double-click.
// `npm run dev`   -> normal dev server with hot reload.
export default defineConfig({ base: "./", plugins: [react(), viteSingleFile()] });
