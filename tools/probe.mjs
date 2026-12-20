// Dev helper: visit app pages as a role and print console errors + view text. Usage: node tools/probe.mjs owner home,records
import { chromium } from '@playwright/test';
import { start } from './server.mjs';
const [role = 'owner', pages = 'home'] = process.argv.slice(2);
const Q = { owner: 0, accountant: 1, buyer: 2, admin: 3 };
const srv = await start(5198), b = await chromium.launch(), p = await b.newPage();
p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text()); }); p.on('pageerror', (e) => console.log('PAGE ERROR:', String(e)));
await p.goto('http://localhost:5198/app/#/login'); await p.locator(`[data-q="${Q[role]}"]`).click(); await p.waitForSelector('#view');
for (const name of pages.split(',')) { await p.goto('http://localhost:5198/app/#/' + name); await p.waitForTimeout(1200); console.log('==', name, '=>', (await p.locator('#view').innerText()).replace(/\s+/g, ' ').slice(0, 300)); }
await b.close(); srv.close();
