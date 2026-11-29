import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Rutas relativas para poder servir la web desde GitHub Pages (subcarpeta del repo)
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022' },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'jsdom',
  },
});
