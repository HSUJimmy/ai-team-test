// 測試用靜態伺服器：只在 /ai-team-test/ 底下提供 site/，其他路徑一律 404
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const BASE = '/ai-team-test/';
const ROOT = path.join(__dirname, '..', 'site');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

http.createServer((req, res) => {
  const notFound = () => { res.writeHead(404); res.end('Not found'); };
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return notFound();
  }
  if (!pathname.startsWith(BASE)) return notFound();
  let file = path.join(ROOT, pathname.slice(BASE.length));
  if (pathname.endsWith('/')) file = path.join(file, 'index.html');
  if (!file.startsWith(ROOT + path.sep)) return notFound();
  fs.readFile(file, (err, data) => {
    if (err) return notFound();
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(Number(process.argv[2]), '127.0.0.1');
