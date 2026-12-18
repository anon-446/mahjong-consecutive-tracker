// Tiny static server for public/, for trying the page locally:  node src/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const port = Number(process.argv[2] || process.env.PORT || 8080);

createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\]|\.\.)+/, '');
    try {
        const body = await readFile(join(dir, path || 'index.html'));
        res.writeHead(200, { 'content-type': types[extname(path || '.html')] || 'application/octet-stream', 'cache-control': 'no-cache' });
        res.end(body);
    } catch {
        res.writeHead(404).end('not found');
    }
}).listen(port, () => console.error(`Serving ${dir} at http://localhost:${port}/`));
