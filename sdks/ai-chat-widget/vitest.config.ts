import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const aiChatVueDistDir = path.resolve(__dirname, '../ai-chat-vue/dist').replace(/\\/g, '/');

export default defineConfig({
  plugins: [
    vue({
      customElement: /\.ce\.vue$/,
    }),
  ],
  resolve: {
    alias: [
      {
        find: /^@fyraopen\/ai-chat-vue\/style\.css(\?.*)?$/,
        replacement: `${aiChatVueDistDir}/ai-chat-vue.css$1`,
      },
      {
        find: '@fyraopen/ai-chat-vue',
        replacement: `${aiChatVueDistDir}/index.js`,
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
