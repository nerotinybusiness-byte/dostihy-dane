import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
    plugins: [react()],
    resolve: {
        alias: {
            '@dostihy-dane/shared': resolve(__dirname, '../shared/src'),
        },
    },
    server: {
        port: 5173,
        host: true, // Allow network access (Hamachi/Net)
        proxy: {
            '/socket.io': {
                target: 'http://localhost:3001',
                ws: true,
            },
        },
    },
    build: {
        outDir: 'dist',
        sourcemap: true,
    },
});
