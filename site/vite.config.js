import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative paths, so the site works at /minusvoice/ and anywhere else
export default defineConfig({ base: './', plugins: [react()], build: { chunkSizeWarningLimit: 700 } });
