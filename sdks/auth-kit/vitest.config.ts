import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tsSdkDistDir = path.resolve(__dirname, '../ts/dist').replace(/\\/g, '/');
const themeTokensDir = path.resolve(__dirname, '../theme-tokens').replace(/\\/g, '/');

export default defineConfig({
  plugins: [
    vue({
      customElement: /\.ce\.vue$/,
    }),
  ],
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
  test: {
    environment: 'happy-dom',
    css: true,
    include: ['tests/**/*.test.ts'],
    globals: false,
    testTimeout: 15000,
  },
});
