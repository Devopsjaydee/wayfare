import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';

console.log('Before Vite import');

const { createServer: createViteServer } = await import('vite');

console.log('Vite imported, creating server...');

try {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  console.log('Vite server created');
} catch (viteErr) {
  console.warn('Vite dev server failed:', viteErr instanceof Error ? viteErr.message : String(viteErr));
}

console.log('Done');