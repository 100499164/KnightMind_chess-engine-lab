import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Ficheros de public/ que no hace falta guardar para jugar sin conexión
const SKIP_PUBLIC = new Set(['og.png', 'robots.txt', 'sitemap.xml', 'CREDITS.md']);

function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(path, root);
    return SKIP_PUBLIC.has(entry.name) ? [] : [relative(root, path).replaceAll('\\', '/')];
  });
}

/** Genera dist/sw.js a partir de pwa/sw.js con la lista de ficheros del build y una versión. */
function serviceWorker(): Plugin {
  return {
    name: 'knightmind-service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = ['./', ...Object.keys(bundle), ...listFiles('public')].sort();
      const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12);
      const source = readFileSync('pwa/sw.js', 'utf8')
        .replace('__VERSION__', version)
        .replace('self.__PRECACHE__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // Rutas relativas para poder servir la web desde GitHub Pages (subcarpeta del repo)
  base: './',
  worker: { format: 'es' },
  // La tabla de aperturas (~700 KB, 86 KB comprimida) ya va en su propio fragmento y se carga solo en el
  // análisis de partidas: el aviso de tamaño no aporta nada
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },
  plugins: [serviceWorker()],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'jsdom',
    setupFiles: ['tests/unit/setup.ts'],
  },
});
