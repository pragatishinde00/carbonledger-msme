// Lists every t('key','English') pair found in the source, so hi.json / mr.json can be checked for coverage.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = new URL('../js/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const files = []; (function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') && files.push(p); } })(root);
const out = {};
const re = /\bt\(\s*(['"`])([\w.]+)\1\s*,\s*(['"`])((?:\\.|(?!\3)[^\\])*)\3/g;
for (const f of files) { const s = readFileSync(f, 'utf8'); let m; while ((m = re.exec(s))) out[m[2]] = m[4].replace(/\\'/g, "'"); }
// dynamic keys
const extra = JSON.parse(readFileSync(new URL('./i18n-dynamic.json', import.meta.url)));
Object.assign(out, extra);
writeFileSync(new URL('./i18n-keys.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(Object.keys(out).length, 'keys');
