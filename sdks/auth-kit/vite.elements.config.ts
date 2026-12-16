import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tsSdkDistDir = path.resolve(__dirname, '../ts/dist').replace(/\\/g, '/');
const themeTokensDir = path.resolve(__dirname, '../theme-tokens').replace(/\\/g, '/');

// Builds the zero-framework Shadow DOM Custom Elements ESM entry (`dist/elements.js`)
// with `vue` bundled cleanly so React/Angular/Vanilla Vite apps never fail on "vue".
export default defineConfig({
  plugins: [
    vue({
      customElement: /\.ce\.vue$/,
    }),
  ],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  resolve: {
    alias: [
      {
        find: '@fyraopen/fyrax-sdk/embed',
        replacement: `${tsSdkDistDir}/embed.js`,
      },
      {
        find: '@fyraopen/fyrax-sdk',
        replacement: `${tsSdkDistDir}/index.js`,
      },
      {
        find: '@fyraopen/theme-tokens',
        replacement: `${themeTokensDir}/src/index.mjs`,
      },
    ],
  },
  build: {
    lib: {
      entry: path.resolve(__dirname, 'src/elements.ts'),
      formats: ['es'],
      fileName: () => 'elements.js',
    },
    rollupOptions: {
      external: [],
    },
    cssCodeSplit: false,
    sourcemap: true,
    emptyOutDir: false,
  },
});
