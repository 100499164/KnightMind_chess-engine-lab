import { defineConfig } from 'vite';

export default defineConfig({
  // Rutas relativas para poder servir la web desde GitHub Pages (subcarpeta del repo)
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022' },
});
