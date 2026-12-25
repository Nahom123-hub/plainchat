// Runs tools/capture-page.js on a synthetic claude.ai page full of planted secrets.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { after, before, describe, test } from 'node:test';

const { chromium } = createRequire(import.meta.url)('playwright');
const script = await readFile(new URL('../tools/capture-page.js', import.meta.url), 'utf8');
const UUID = '3f2b8c1e-9a4d-4e7f-b1c2-7d8e9f0a1b2c';

// Every planted secret contains "zq", which appears nowhere else.
const PAGE = `<!doctype html><html lang="en" data-mode="dark" class="h-screen" data-user="zqhtmlattr">
<head><title>zqdoctitle</title><meta name="zqmetaname" content="zqmeta"><style>body{background:#111;color:#eee}/* zqcss */</style></head>
<body class="bg-bg-100 zqclass@mail.com zq-${UUID}" style="--owner:'zqcssvar'" data-zq123456="1">
<!-- zqcomment -->
<nav aria-label="Sidebar"><ul>
  <li><a href="/chat/${UUID}?q=zqquery#zqhash" title="zqtitle">zqchattitle one</a>
      <button aria-label="zqlistlabel" data-testid="row-menu">…</button></li>
  ${'<li><a href="/chat/zqsegment">zqchattitle</a></li>'.repeat(12)}
</ul></nav>
<main id="main-content" class="@container/main mx-auto">
  <div id="zqid-42" data-owner="zqdata" data-testid="user-${UUID}" data-state="zqstate@mail.com" data-side="zq${'long'.repeat(30)}">zqtext zqtext</div>
  <div data-testid="user-message" style="max-width:640px;padding:8px;border-radius:12px">zqmessage<!--zqc2--></div>
  <button aria-label="More options for zqforlabel">a</button>
  <button aria-label="Rename “zqquoted”">b</button>
  <button aria-label="Chat: zqcolon">c</button>
  <button aria-haspopup="menu" aria-label="zqpopup"><span>zqname</span></button>
  <div aria-label="zqdivlabel">d</div>
  <button aria-label="Send message" type="button"><svg viewBox="0 0 1 1"><title>zqsvgtitle</title><path d="M0 zqpath"/></svg></button>
  <a href="https://zqhost.example/zqexternal">e</a><a href="mailto:zqmail@example.com">f</a>
  <img src="/zqimg.png" alt="zqalt">
  <input value="zqvalue" placeholder="zqplaceholder" name="zqinputname">
  <textarea placeholder="zqph2">zqtextarea</textarea>
  <div contenteditable="true" data-placeholder="zqph3" aria-label="Write your prompt"><p>zqdraft</p></div>
  <pre><code class="language-js"><span style="color:red">zqcode</span></code></pre>
  <iframe srcdoc="<p>zqiframe</p>"></iframe>
  <script>window.zq = 'zqscript'</script><noscript>zqnoscript</noscript>
</main></body></html>`;

let browser, page, out, raw, fileName, before_, after_, logs = [], requests = [];

const find = (node, pred, found = []) => {
  if (typeof node === 'string') return found;
  if (pred(node)) found.push(node);
  node.children.forEach((c) => find(c, pred, found));
  return found;
};

describe('page capture', () => {
  before(async () => {
    browser = await chromium.launch();
    page = await browser.newPage({ acceptDownloads: true });
    await page.route('**/*', (route) => route.request().url() === `https://claude.ai/chat/${UUID}`
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE })
      : route.abort());
    await page.goto(`https://claude.ai/chat/${UUID}`);
    page.on('console', (m) => logs.push(m.text()));
    page.on('request', (r) => !r.url().startsWith('blob:') && requests.push(r.url()));
    before_ = await page.content();
    const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(script)]);
    after_ = await page.content();
    fileName = download.suggestedFilename();
    raw = await readFile(await download.path(), 'utf8');
    out = JSON.parse(raw);
  });
  after(() => browser?.close());

  test('leaks none of the planted secrets', () => {
    assert.deepEqual(raw.match(/.{0,30}zq.{0,30}/gi), null);
    assert.ok(!raw.includes(UUID));
  });

  test('leaves the page untouched and makes no requests', () => {
    assert.equal(after_, before_);
    assert.deepEqual(requests, []);
  });

  test('names the file and says so', () => {
    assert.equal(fileName, 'plainchat-capture-dark-chat.json');
    assert.ok(logs.some((l) => l.startsWith('Done!') && l.includes(fileName)));
  });

  test('keeps the structure a selector needs', () => {
    const one = (pred) => find(out.tree, pred)[0];
    assert.equal(out.tree.attrs['data-mode'], 'dark');
    assert.match(one((n) => n.tag === 'main').attrs.class, /@container\/main mx-auto/);
    assert.equal(one((n) => n.tag === 'main').attrs.id, 'main-content');
    assert.equal(one((n) => n.tag === 'nav').attrs['aria-label'], 'Sidebar');
    assert.ok(one((n) => n.attrs['aria-label'] === 'Send message'));
    assert.ok(one((n) => n.attrs['aria-label'] === 'Write your prompt'));
    assert.equal(one((n) => n.tag === 'a').attrs.href, '/chat');
    const msg = one((n) => n.attrs['data-testid'] === 'user-message');
    assert.deepEqual(msg.children, ['xxxxxxxx']);
    assert.equal(msg.style.maxWidth, '640px');
    assert.equal(msg.style.radius, '12px');
    assert.equal(msg.style.box.length, 4);
    assert.deepEqual(one((n) => n.tag === 'svg').children, []);
    const list = one((n) => n.tag === 'ul');
    assert.equal(list.children.length, 6); // the row with a menu, then 5 plain rows
    assert.equal(list.skippedSimilar, 7);
    assert.equal(find(out.tree, (n) => ['script', 'noscript', 'style', 'head'].includes(n.tag)).length, 0);
  });
});
