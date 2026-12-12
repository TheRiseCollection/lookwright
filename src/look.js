import { chromium } from 'playwright';
import { existsSync } from 'node:fs';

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
  'display', 'gap', 'opacity',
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

export function pageKey(url) {
  const u = new URL(url);
  return u.pathname + u.search;
}

// One entry per element kind (tag + classes), with its styles. Adding a paragraph
// changes nothing; changing what a paragraph looks like does.
export async function collect(page, props = PROPS) {
  return page.evaluate((props) => {
    const facts = {};
    for (const el of document.body.querySelectorAll('*')) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'BR'].includes(el.tagName)) continue;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const cls = [...el.classList].sort().join('.');
      const key = el.tagName.toLowerCase() + (cls ? '.' + cls : '');
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden') continue;
      const style = {};
      for (const p of props) style[p] = s.getPropertyValue(p);
      if (el.tagName === 'IMG' || el.tagName === 'SVG' || el.tagName === 'svg') style.size = `${Math.round(box.width)}x${Math.round(box.height)}`;
      if (!facts[key]) facts[key] = style;
      else if (facts[key].size && facts[key].size !== style.size) facts[key].size = 'mixed';
    }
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
        const res = await page.goto(url, { waitUntil: 'load' });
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

// Returns a list of plain changes: what an agent (or a person) needs to fix.
export function diff(before, after) {
  const out = [];
  for (const page of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[page], b = after[page];
    if (!a) { out.push({ kind: 'new page', page }); continue; }
    if (!b) { out.push({ kind: 'missing page', page }); continue; }
    for (const el of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!a[el]) { out.push({ kind: 'added', page, el }); continue; }
      if (!b[el]) { out.push({ kind: 'removed', page, el }); continue; }
      for (const prop of new Set([...Object.keys(a[el]), ...Object.keys(b[el])])) {
        if (a[el][prop] !== b[el][prop]) out.push({ kind: 'changed', page, el, prop, from: a[el][prop], to: b[el][prop] });
      }
    }
  }
  return out;
}

export function format(changes) {
  return changes.map((c) => {
    const head = `${c.kind.padEnd(8)} ${c.page}  ${c.el ?? ''}`.trimEnd();
    return c.kind === 'changed' ? `${head}\n         ${c.prop}: ${c.from} -> ${c.to}` : head;
  }).join('\n');
}

export const hasBrowser = () => existsSync(chromium.executablePath());
