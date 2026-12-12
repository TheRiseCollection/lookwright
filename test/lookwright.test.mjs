import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { diff } from '../src/look.js';

const CLI = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'lookwright-'));
const site = { css: 'button.primary{padding:12px 20px;background:#17132b;color:#fff;border-radius:6px}', extra: '' };
const html = () => `<!doctype html><html><head><title>Fixture</title><style>body{font-family:sans-serif;margin:0}${site.css}</style></head>
<body><h1>Hello</h1><p>Some text.</p>${site.extra}<button class="primary">Buy</button></body></html>`;

let server, url;
before(async () => {
  server = createServer((req, res) => {
    if (req.url === '/missing') { res.writeHead(404); return res.end('nope'); }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(html());
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}/`;
});
after(() => server.close());

// Async on purpose: the test server lives in this process, so a sync spawn would block it.
const run = (...args) => new Promise((resolve) => {
  const p = spawn(process.execPath, [CLI, ...args], { cwd: dir });
  let stdout = '', stderr = '';
  p.stdout.on('data', (d) => (stdout += d));
  p.stderr.on('data', (d) => (stderr += d));
  p.on('close', (status) => resolve({ status, stdout, stderr }));
});

test('record, then check passes on the same look', async () => {
  const r = await run('record', url);
  assert.equal(r.status, 0, r.stderr);
  const saved = JSON.parse(readFileSync(join(dir, 'look.json'), 'utf8'));
  assert.deepEqual(saved.pages, [url]);
  assert.ok(saved.look['/ @ phone']['button.primary']);
  const c = await run('check');
  assert.equal(c.status, 0, c.stdout + c.stderr);
  assert.match(c.stdout, /look matches/);
});

test('more content of the same kind is not a look change', async () => {
  site.extra = '<p>Another paragraph an agent added.</p>';
  const c = await run('check');
  site.extra = '';
  assert.equal(c.status, 0, c.stdout);
});

test('a padding change fails and says exactly what changed', async () => {
  site.css = site.css.replace('12px 20px', '10px 16px');
  const c = await run('check');
  assert.equal(c.status, 1);
  assert.match(c.stdout, /button\.primary\n\s+padding-top: 12px -> 10px/);
  const j = JSON.parse((await run('check', '--json')).stdout);
  assert.equal(j.ok, false);
  assert.ok(j.changes.some((x) => x.prop === 'padding-left' && x.from === '20px' && x.to === '16px'));
  site.css = site.css.replace('10px 16px', '12px 20px');
});

test('a new kind of element is reported, and fails only with --strict', async () => {
  site.extra = '<div class="promo">50% off</div>';
  const c = await run('check');
  const strict = await run('check', '--strict');
  site.extra = '';
  assert.equal(c.status, 0, c.stdout);
  assert.match(c.stdout, /new\s+\/ @ desktop\s+div\.promo/);
  assert.equal(strict.status, 1);
});

test('--serve checks a built folder by path', async () => {
  const build = mkdtempSync(join(tmpdir(), 'lookwright-build-'));
  writeFileSync(join(build, 'index.html'), html());
  const sub = mkdtempSync(join(tmpdir(), 'lookwright-serve-'));
  const go = (...a) => new Promise((resolve) => {
    const p = spawn(process.execPath, [CLI, ...a], { cwd: sub });
    let stdout = ''; p.stdout.on('data', (d) => (stdout += d)); p.stderr.on('data', (d) => (stdout += d));
    p.on('close', (status) => resolve({ status, stdout }));
  });
  assert.equal((await go('record', '--serve', build, '/')).status, 0);
  assert.equal((await go('check', '--serve', build)).status, 0);
  writeFileSync(join(build, 'index.html'), html().replace('12px 20px', '14px 20px'));
  const bad = await go('check', '--serve', build);
  assert.equal(bad.status, 1, bad.stdout);
  assert.match(bad.stdout, /padding-top: 12px -> 14px/);
});

test('prove passes on a live page and fails on a missing one or missing text', async () => {
  const ok = await run('prove', url, '--expect', 'Buy');
  assert.equal(ok.status, 0, ok.stderr);
  const p = JSON.parse(ok.stdout);
  assert.equal(p.status, 200);
  assert.deepEqual(p.headings, ['Hello']);
  assert.equal((await run('prove', url, '--expect', 'Sold out')).status, 1);
  assert.equal((await run('prove', url + 'missing')).status, 1);
});

test('gate fails a baseline change without Approved-look: and passes one with it', () => {
  const repo = mkdtempSync(join(tmpdir(), 'lookwright-git-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: repo });
  const gate = () => spawnSync(process.execPath, [CLI, 'gate', '--range', 'HEAD~1..HEAD'], { cwd: repo, encoding: 'utf8' });
  git('init', '-q');
  writeFileSync(join(repo, 'look.json'), '{}'); git('add', '.'); git('commit', '-qm', 'start');

  writeFileSync(join(repo, 'look.json'), '{"a":1}'); git('commit', '-qam', 'agent tweak');
  assert.equal(gate().status, 1);

  writeFileSync(join(repo, 'look.json'), '{"a":2}');
  git('commit', '-qam', 'bigger buttons', '-m', 'Approved-look: Joshua, "make the buttons bigger"');
  assert.equal(gate().status, 0);

  // An approval on a commit that does not touch look.json approves nothing.
  writeFileSync(join(repo, 'look.json'), '{"a":3}'); writeFileSync(join(repo, 'x.txt'), 'x');
  git('add', 'look.json'); git('commit', '-qm', 'sneaky');
  git('add', 'x.txt'); git('commit', '-qm', 'other', '-m', 'Approved-look: Joshua, "ok"');
  const r = spawnSync(process.execPath, [CLI, 'gate', '--range', 'HEAD~2..HEAD'], { cwd: repo, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /sneaky/);
});

test('diff: new values fail, gone kinds and value sets do not', () => {
  const a = { '/ @ phone': { p: { color: ['red', 'white'] }, h1: {}, 'div.art': { size: ['440x231'] }, 'div.card-img': { size: ['300x300', '300x420'] } } };
  const b = { '/ @ phone': { p: { color: ['white', 'blue'] }, nav: {}, 'div.art': { size: ['440x276'] }, 'div.card-img': { size: ['300x500'] } } };
  const d = diff(a, b);
  assert.deepEqual(d.map((c) => c.kind + ':' + (c.prop ?? c.el)).sort(), ['changed:color', 'changed:size', 'new:nav']);
  assert.equal(d.find((c) => c.prop === 'color').to, 'blue');
});
