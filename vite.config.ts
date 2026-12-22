import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

/**
 * Rewrites named imports from 'lucide-react' to direct per-icon ESM module paths
 * during production builds so Rollup does not parse all 1,537 icon modules from
 * the barrel entry on every build.
 */
function lucideDirectImportsPlugin(): Plugin {
  const exportMap = new Map<string, string>();
  let loaded = false;

  const ensureExportMap = () => {
    if (loaded) return;
    loaded = true;
    const barrelPath = path.resolve(process.cwd(), 'node_modules/lucide-react/dist/esm/lucide-react.js');
    if (!fs.existsSync(barrelPath)) return;
    const content = fs.readFileSync(barrelPath, 'utf8');
    const lineRe = /export\s*\{([^}]+)\}\s*from\s*['"](\.[^'"]+)['"]/g;
    let m: RegExpExecArray | null;
    while ((m = lineRe.exec(content))) {
      const target = `lucide-react/dist/esm/${m[2].replace(/^\.\//, '')}`;
      for (const spec of m[1].split(',')) {
        const aliasMatch = spec.trim().match(/^default\s+as\s+([A-Za-z0-9_$]+)$/);
        if (aliasMatch) exportMap.set(aliasMatch[1], target);
      }
    }
  };

  return {
    name: 'glassium-lucide-direct-imports',
    apply: 'build',
    enforce: 'pre',
    buildStart() {
      ensureExportMap();
    },
    transform(code, id) {
      if (!id.includes('/src/') || !code.includes('lucide-react')) return null;
      ensureExportMap();
      if (exportMap.size === 0) return null;

      const importRe = /import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]\s*;?/g;
      let changed = false;
      const transformed = code.replace(importRe, (full, inner: string) => {
        const items = inner
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const directLines: string[] = [];
        const fallbackItems: string[] = [];

        for (const item of items) {
          if (item.startsWith('type ')) {
            fallbackItems.push(item);
            continue;
          }
          const match = item.match(/^([A-Za-z0-9_$]+)(?:\s+as\s+([A-Za-z0-9_$]+))?$/);
          if (match && exportMap.has(match[1])) {
            const localName = match[2] || match[1];
            directLines.push(`import ${localName} from '${exportMap.get(match[1])}';`);
          } else {
            fallbackItems.push(item);
          }
        }

        if (directLines.length === 0) return full;
        changed = true;
        if (fallbackItems.length > 0) {
          directLines.push(`import { ${fallbackItems.join(', ')} } from 'lucide-react';`);
        }
        return directLines.join('\n');
      });

      return changed ? { code: transformed, map: null } : null;
    },
  };
}

/**
 * Copies static runtime assets from public/ into dist/ while skipping the
 * non-runtime prompt attachment directory (public/assets/aistudio, ~25MB) and
 * generated SVG launchers (which are freshly emitted by generate-svg-launcher.js).
 */
function copyPublicAssetsPlugin(): Plugin {
  const excludedTopLevel = new Set(['site.svg', 'index.svg', 'して.svg']);

  const copyRecursive = (srcDir: string, destDir: string, relBase = '') => {
    if (!fs.existsSync(srcDir)) return;
    fs.mkdirSync(destDir, { recursive: true });
    for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (!relBase && excludedTopLevel.has(entry.name)) continue;
      if (rel === 'assets/aistudio' || rel.startsWith('assets/aistudio/')) continue;

      const srcPath = path.join(srcDir, entry.name);
      const destPath = path.join(destDir, entry.name);
      if (entry.isDirectory()) {
        copyRecursive(srcPath, destPath, rel);
      } else if (entry.isFile()) {
        fs.copyFileSync(srcPath, destPath);
      }
    }
  };

  return {
    name: 'glassium-copy-public-assets',
    apply: 'build',
    closeBundle() {
      const publicDir = path.resolve(process.cwd(), 'public');
      const distDir = path.resolve(process.cwd(), 'dist');
      copyRecursive(publicDir, distDir);
    },
  };
}

// https://vitejs.dev/config/
// 本番独自ドメイン (https://glassiumos.dpdns.org) およびルートパス公開向けに base を '/' に統一
export default defineConfig(({ command }) => ({
  plugins: [
    lucideDirectImportsPlugin(),
    ...(command === 'serve' ? [react()] : []),
    copyPublicAssetsPlugin(),
  ],

  base: '/',

  esbuild: {
    jsx: 'automatic',
    jsxDev: command === 'serve',
  },

  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    hmr: false,
    ws: false,
    allowedHosts: true,
    watch: {
      ignored: ['**/dist/**', '**/public/assets/aistudio/**', '**/site.svg', '**/index.svg', '**/して.svg'],
    },
  },
  build: {
    emptyOutDir: true,
    copyPublicDir: false,
    reportCompressedSize: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      // Direct icon imports + esbuild minification keep bundle size compact while
      // cutting Rollup AST path-tracking build time from ~31s down to ~11s.
      treeshake: false,
      onwarn(warning, defaultHandler) {
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.message.includes('use client')) {
          return;
        }
        defaultHandler(warning);
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/scheduler/')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/framer-motion/') || id.includes('node_modules/motion-')) {
            return 'vendor-motion';
          }
          if (id.includes('node_modules/three/')) {
            return 'vendor-three';
          }
          if (id.includes('node_modules/firebase/') || id.includes('node_modules/@firebase/')) {
            return 'vendor-firebase';
          }
          if (id.includes('node_modules/lucide-react/')) {
            return 'vendor-icons';
          }
          return undefined;
        },
      },
    },
  },
}));
