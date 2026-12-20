import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const J = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const keys = J('../../tools/i18n-keys.json'), hi = J('../../i18n/hi.json'), mr = J('../../i18n/mr.json');
for (const [name, d] of [['hi', hi], ['mr', mr]]) {
  test(`${name}.json covers every UI key`, () => {
    const missing = Object.keys(keys).filter((k) => !(k in d));
    assert.deepEqual(missing, []);
  });
  test(`${name}.json keeps placeholders intact`, () => {
    for (const [k, en] of Object.entries(keys)) { const ph = (en.match(/\{\w+\}/g) || []).sort().join(); const tr = ((d[k] || '').match(/\{\w+\}/g) || []).sort().join(); assert.equal(tr, ph, k); }
  });
}
