import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/client',
  publicDir: 'public',
  // 試作の棚に出す「この版」（いつ作られた版か）
  define: { __BUILD_AT__: JSON.stringify(new Date().toISOString()) },
  build: {
    outDir: '../../dist/client',
    emptyOutDir: true,
    target: 'es2020',
  },
});
