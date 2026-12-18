// Tiny static server for local use. Any static host works in production.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT) || 4510;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
    if (!file.startsWith(root) || file.slice(root.length).split(sep).some((p) => p.startsWith('.'))) throw new Error('outside');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
}).on('error', async (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  // Never switch ports on our own: the browser keeps maps per address, so they would seem to vanish.
  const page = await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(2000) }).then((r) => r.text(), () => '');
  if (page.includes('<title>Rootling</title>')) console.log(`Rootling is already running: http://localhost:${port}`);
  else {
    console.error(`Port ${port} is used by another program. Choose another: PORT=${port + 1} npm start`);
    process.exitCode = 1;
  }
}).listen(port, '127.0.0.1', () => console.log(`Rootling: http://localhost:${port}`));
