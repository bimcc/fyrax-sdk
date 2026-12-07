import { defineConfig } from 'vite';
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
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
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
  build: {
    lib: {
      entry: path.resolve(__dirname, 'src/standalone.ts'),
      name: 'FyraAiChatWidgetBundle',
      formats: ['iife'],
      fileName: () => 'fyra-ai-chat-widget.iife.js',
    },
    rollupOptions: {
      external: [],
    },
    cssCodeSplit: false,
    sourcemap: false,
    emptyOutDir: false,
  },
});
