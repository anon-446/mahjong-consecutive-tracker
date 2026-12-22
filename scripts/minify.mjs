// Minifies a copy of the site in place, for the deploy (see track.yml):
//   cp -r public dist && node scripts/minify.mjs dist
// Nothing is written unless every file minifies, so a failure leaves a working copy.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { transform } from 'esbuild';

const dir = process.argv[2];
if (!dir) {
    console.error('Usage: node scripts/minify.mjs <copy of public/>');
    process.exit(1);
}

// Line breaks stay: they separate words, and end the // comments in inline scripts.
const minifyHtml = text => text.replace(/<!--[\s\S]*?-->/g, '').replace(/\s*\n\s*/g, '\n').trim() + '\n';

const out = [];
for (const name of readdirSync(dir)) {
    const ext = extname(name);
    if (!['.js', '.css', '.html'].includes(ext)) continue;
    const text = readFileSync(join(dir, name), 'utf8');
    const small = ext === '.html' ? minifyHtml(text)
        : (await transform(text, { loader: ext.slice(1), minify: true, charset: 'utf8' })).code;
    out.push({ name, small, before: Buffer.byteLength(text), after: Buffer.byteLength(small) });
}
for (const { name, small } of out) writeFileSync(join(dir, name), small);

const sum = key => out.reduce((n, f) => n + f[key], 0);
for (const f of out) console.log(`${f.name}: ${f.before} -> ${f.after} bytes`);
console.log(`Total: ${sum('before')} -> ${sum('after')} bytes`);
