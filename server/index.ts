import express from 'express';
import path from 'node:path';
import { createApp } from './app';
import { config } from './config';

const app = createApp();
if (config.isProduction) {
  // In production the same server also sends the web pages.
  const pages = path.resolve('dist/client');
  app.use(express.static(pages));
  app.use((_req, res) => res.sendFile(path.join(pages, 'index.html')));
}
app.listen(config.port, () => console.log(`Jonaki is running on http://localhost:${config.port}`));
