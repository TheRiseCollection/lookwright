#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { snapshot, diff, format, failing, launch, serve, VIEWPORTS } from './look.js';
import { unapproved, defaultRange, shallow } from './gate.js';

const require = createRequire(import.meta.url);
const pkg = require('../package.json');

const HELP = `lookwright ${pkg.version}: your site's look, locked until a person says it can change.

  lookwright record <url...>   save how the pages look (look.json)
  lookwright check [url...]    fail if anything looks different, or a button, field or whole page is gone
  lookwright gate              fail if look.json changed without an Approved-look: line
  lookwright prove <url>       print proof a page is live (JSON)
  lookwright doctor            check Node, Playwright and the browser

Options
  --file <path>          baseline file (default look.json)
  --serve <dir>          serve a built site folder and check pages by path (record --serve build / /about)
  --spa                  with --serve: index.html answers every address that has no file (a single-page app)
  --base <origin>        swap the saved pages' origin, e.g. --base http://localhost:4173
  --strict               also fail on element kinds the saved look never had
  --viewports <list>     desktop,phone (default) or sizes like 1280x800,375x667
  --range <git range>    for gate (default origin/main..HEAD)
  --expect <text>        for prove: fail unless the page shows this text
  --json                 machine output
`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    file: { type: 'string', default: 'look.json' },
    base: { type: 'string' },
    serve: { type: 'string' },
    spa: { type: 'boolean', default: false },
    strict: { type: 'boolean', default: false },
    viewports: { type: 'string' },
    range: { type: 'string' },
    expect: { type: 'string' },
    json: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h' },
    version: { type: 'boolean', short: 'v' },
  },
});
const [cmd, ...args] = positionals;

function viewports(list) {
  if (!list) return VIEWPORTS;
  return Object.fromEntries(list.split(',').map((v) => {
    if (VIEWPORTS[v]) return [v, VIEWPORTS[v]];
    const m = v.match(/^(\d+)x(\d+)$/);
    if (!m) throw new Error(`unknown viewport "${v}" (use desktop, phone or WIDTHxHEIGHT)`);
    return [v, { width: +m[1], height: +m[2] }];
  }));
}

// With --serve, pages are paths on a local server for that folder; the server runs for the whole command.
let server;
async function resolvePages(pages) {
  if (opt.serve) {
    server ??= await serve(opt.serve, opt.spa);
    return pages.map((p) => new URL(p, server.url).href);
  }
  return rebase(pages);
}

function rebase(urls) {
  if (!opt.base) return urls;
  return urls.map((u) => { const x = new URL(u); return new URL(x.pathname + x.search, opt.base).href; });
}

function readBaseline() {
  if (!existsSync(opt.file)) throw new Error(`${opt.file} not found. Run: lookwright record <url...>`);
  return JSON.parse(readFileSync(opt.file, 'utf8'));
}

async function record() {
  const old = existsSync(opt.file) ? JSON.parse(readFileSync(opt.file, 'utf8')) : null;
  const pages = args.length ? args : old?.pages;
  if (!pages?.length) throw new Error('give the pages to record: lookwright record http://localhost:3000/ http://localhost:3000/about (or --serve build / /about)');
  const vp = opt.viewports ? viewports(opt.viewports) : old?.viewports ?? VIEWPORTS;
  const look = await snapshot(await resolvePages(pages), vp);
  writeFileSync(opt.file, JSON.stringify({ lookwright: 1, pages, viewports: vp, look }, null, 2) + '\n');
  const kinds = Object.values(look).reduce((n, p) => n + Object.keys(p).length, 0);
  console.log(`saved ${opt.file}: ${Object.keys(look).length} page views, ${kinds} element styles`);
  console.log('Commit it. If a person asked for this look, add a line to the commit message:');
  console.log('  Approved-look: <name>, "<what they asked for>"');
}

async function check() {
  const base = readBaseline();
  const pages = args.length ? args : base.pages;
  const vp = opt.viewports ? viewports(opt.viewports) : base.viewports;
  const look = await snapshot(await resolvePages(pages), vp);
  const keep = new Set(Object.keys(look));
  // Everything saved must be measured, unless the command names the pages or sizes itself.
  const before = Object.fromEntries(Object.entries(base.look).filter(([k]) => keep.has(k) || (!args.length && k.slice(k.lastIndexOf(' @ ') + 3) in vp)));
  const changes = diff(before, look);
  const bad = failing(changes, opt.strict);
  if (opt.json) console.log(JSON.stringify({ ok: !bad.length, changes }, null, 2));
  else {
    if (changes.length) console.log(format(changes));
    if (!bad.length) console.log(`${changes.length ? '\n' : ''}look matches ${opt.file} (${keep.size} page views)`);
    else {
      console.log(`\n${bad.length} change(s) from ${opt.file}.`);
      console.log('Not asked for? Fix the code. Asked for? Run lookwright record and commit with an Approved-look: line.');
    }
  }
  return bad.length ? 1 : 0;
}

function gate() {
  if (shallow()) throw new Error('gate cannot judge a shallow clone: fetch the full history first (actions/checkout: fetch-depth: 0)');
  const range = opt.range ?? defaultRange();
  const bad = unapproved(opt.file, range);
  if (opt.json) console.log(JSON.stringify({ ok: !bad.length, range, unapproved: bad }, null, 2));
  else if (!bad.length) console.log(`gate ok: every change to ${opt.file} in ${range} is approved`);
  else {
    for (const c of bad) console.log(`unapproved  ${c.sha}  ${c.subject}`);
    console.log(`\n${opt.file} changed without an "Approved-look: <name>, \"<request>\"" line in the commit message.`);
  }
  return bad.length ? 1 : 0;
}

async function prove() {
  const url = args[0];
  if (!url) throw new Error('lookwright prove <url>');
  const browser = await launch();
  const proof = { url, checkedAt: new Date().toISOString() };
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    const res = await page.goto(url, { waitUntil: 'load' });
    const text = await page.locator('body').innerText();
    Object.assign(proof, {
      status: res?.status() ?? null,
      finalUrl: page.url(),
      title: await page.title(),
      headings: (await page.locator('h1, h2').allInnerTexts()).map((s) => s.trim()).filter(Boolean).slice(0, 10),
      errors,
    });
    if (opt.expect) proof.expectFound = text.includes(opt.expect);
    proof.ok = proof.status !== null && proof.status < 400 && proof.expectFound !== false;
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify(proof, null, 2));
  return proof.ok ? 0 : 1;
}

async function doctor() {
  let ok = true;
  const line = (good, msg, fix) => { if (!good) ok = false; console.log(`${good ? 'ok  ' : 'FIX '} ${msg}${!good && fix ? `\n     ${fix}` : ''}`); };
  const major = +process.versions.node.split('.')[0];
  line(major >= 20, `Node ${process.versions.node}`, 'Playwright needs Node 20 or newer. With nvm: nvm install 22 && nvm use 22');
  const pw = require('playwright/package.json').version;
  line(true, `Playwright ${pw}`);
  const exe = chromium.executablePath();
  const own = existsSync(exe);
  line(own || !!process.env.LOOKWRIGHT_CHROME, own ? `Chromium for Playwright ${pw} is installed` : `Chromium for Playwright ${pw} is missing (${exe})`, 'npx playwright install chromium');
  try {
    const b = await launch();
    line(true, `browser starts: ${b.browserType().name()} ${b.version()}`);
    await b.close();
  } catch (e) {
    line(false, 'no browser starts', e.message.split('\n')[0]);
  }
  try { (await import('node:child_process')).execFileSync('git', ['--version']); line(true, 'git found (for lookwright gate)'); }
  catch { line(false, 'git not found', 'lookwright gate needs git'); }
  return ok ? 0 : 1;
}

const commands = { record, check, gate, prove, doctor };
if (opt.version) console.log(pkg.version);
else if (opt.help || !commands[cmd]) { console.log(HELP); process.exitCode = cmd && !opt.help ? 2 : 0; }
else {
  try {
    process.exitCode = (await commands[cmd]()) ?? 0;
  } catch (e) {
    const hint = opt.serve && !opt.spa && / answered 404$/.test(e.message) ? `: ${opt.serve} has no such page. For a single-page app, add --spa` : '';
    console.error(`lookwright: ${e.message}${hint}`);
    process.exitCode = 2;
  } finally {
    await server?.close();   // after an error too: an open server keeps the command running for good
  }
}
