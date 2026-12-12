import { chromium } from 'playwright';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, extname, resolve } from 'node:path';

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
};

// Style facts we keep. Enough to catch "the AI changed the padding", few enough to read.
const PROPS = [
  'color', 'background-color', 'background-image',
  'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-transform', 'text-align', 'text-decoration-line',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-top-style', 'border-top-color', 'border-radius', 'box-shadow',
  'display', 'gap', 'opacity', 'object-fit',
];

// Opens Chromium. If Playwright's own browser build is missing (the most common
// "works on my machine" break), fall back to LOOKWRIGHT_CHROME or installed Chrome.
export async function launch() {
  const path = process.env.LOOKWRIGHT_CHROME;
  if (path) return chromium.launch({ executablePath: path });
  try {
    return await chromium.launch();
  } catch (e) {
    if (!/Executable doesn't exist/.test(e.message)) throw e;
    try {
      return await chromium.launch({ channel: 'chrome' });
    } catch {
      throw new Error("Playwright's Chromium is not installed. Run: npx playwright install chromium\n(or set LOOKWRIGHT_CHROME to a Chrome binary; `npx lookwright doctor` shows what is missing)");
    }
  }
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain', '.xml': 'application/xml' };

// Serves a built site folder: /a -> a, a.html or a/index.html, anything else -> index.html (single-page apps).
export function serve(dir) {
  const root = resolve(dir);
  const pick = (p) => {
    for (const f of [p, p + '.html', join(p, 'index.html')]) {
      try { if (statSync(f).isFile()) return f; } catch {}
    }
    return null;
  };
  const server = createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = (url.includes('..') ? null : pick(join(root, url))) ?? pick(join(root, 'index.html'));
    if (!file) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () =>
    ok({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) })));
}

export function pageKey(url) {
  const u = new URL(url);
  return u.pathname + u.search;
}

// One entry per element kind (tag + classes). Each style is the set of values that kind uses on the
// page. Image-like boxes also record their sizes. A new post changes nothing; a new padding does.
export async function collect(page, props = PROPS) {
  return page.evaluate((props) => {
    const BOX = /(image|img|logo|art|thumb|photo|media|avatar|icon)/i;
    const facts = {};
    for (const el of document.body.querySelectorAll('*')) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'BR'].includes(el.tagName)) continue;
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden') continue;
      const raw = el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className;
      const cls = String(raw || '').trim().split(/\s+/).filter(Boolean).sort().join('.');
      const key = el.tagName.toLowerCase() + (cls ? '.' + cls : '');
      const rec = facts[key] ??= {};
      for (const p of props) (rec[p] ??= new Set()).add(s.getPropertyValue(p));
      if (BOX.test(key) || el.tagName === 'IMG' || el.tagName.toLowerCase() === 'svg') {
        (rec.size ??= new Set()).add(`${Math.round(box.width)}x${Math.round(box.height)}`);
      }
    }
    for (const rec of Object.values(facts)) for (const p of Object.keys(rec)) rec[p] = [...rec[p]].sort();
    return facts;
  }, props);
}

export async function snapshot(urls, viewports = VIEWPORTS) {
  const browser = await launch();
  const look = {};
  try {
    for (const [name, viewport] of Object.entries(viewports)) {
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
      const page = await context.newPage();
      for (const url of urls) {
        const res = await page.goto(url, { waitUntil: 'networkidle' });
        if (!res || res.status() >= 400) throw new Error(`${url} answered ${res ? res.status() : 'nothing'}`);
        await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}' });
        await page.evaluate(() => document.fonts.ready);
        look[`${pageKey(url)} @ ${name}`] = await collect(page);
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return look;
}

// Plain changes: what an agent (or a person) needs to fix.
// A value a kind never had is a change. A box that had one size everywhere must keep it.
// Kinds that are new are reported as "new" (a failure only with strict); kinds that are gone are not
// changes, because a page can simply not show that kind of thing today.
export function diff(before, after) {
  const out = [];
  for (const page of Object.keys(after)) {
    const a = before[page], b = after[page];
    if (!a) { out.push({ kind: 'new page', page }); continue; }
    for (const [el, now] of Object.entries(b)) {
      const was = a[el];
      if (!was) { out.push({ kind: 'new', page, el }); continue; }
      for (const [prop, vals] of Object.entries(now)) {
        const old = [].concat(was[prop] ?? []);
        const fresh = [].concat(vals).filter((v) => !old.includes(v));
        if (!fresh.length) continue;
        if (prop === 'size' && old.length !== 1) continue;
        out.push({ kind: 'changed', page, el, prop, from: old.join(' / '), to: fresh.join(' / ') });
      }
    }
  }
  return out;
}

export const failing = (changes, strict) => changes.filter((c) => strict || c.kind === 'changed');

export function format(changes) {
  return changes.map((c) => {
    const head = `${c.kind.padEnd(8)} ${c.page}  ${c.el ?? ''}`.trimEnd();
    return c.kind === 'changed' ? `${head}\n         ${c.prop}: ${c.from} -> ${c.to}` : head;
  }).join('\n');
}

export const hasBrowser = () => existsSync(chromium.executablePath());
