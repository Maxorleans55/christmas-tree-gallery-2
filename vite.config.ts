import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    base: './',
    server: {
      port: 3000,
      host: '0.0.0.0',
      // Dev proxy for local testing: forwards /api/counter to CounterAPI v2 and sets Authorization header
      proxy: env.COUNTER_SLUG ? {
        '/api/counter': {
          target: 'https://api.counterapi.dev',
          changeOrigin: true,
          secure: true,
          rewrite: (p) => p.replace(/^\/api\/counter/, `/v2/${env.COUNTER_SLUG}`),
          headers: {
            // Inject API key from local env for development only
            Authorization: `Bearer ${env.COUNTER_API_KEY}`
          }
        }
      } : undefined
    },
    plugins: [react()],
    optimizeDeps: { exclude: ['@ffmpeg/ffmpeg'] }, // it starts its own worker, which Vite must not repackage
    define: {
      'process.env.INSTAGRAM_WEBHOOK_URL': JSON.stringify(env.INSTAGRAM_WEBHOOK_URL),
      'process.env.ON_VERCEL': JSON.stringify(Boolean(process.env.VERCEL))
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    }
  };
});
