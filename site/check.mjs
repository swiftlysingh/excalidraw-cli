import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';

const out = fileURLToPath(new URL('./dist/', import.meta.url));
const origin = 'https://excalidraw-cli.promptside.studio';
const routes = ['/', '/examples/', '/guides/claude-code-cursor-architecture-diagrams/'];
const documents = new Map();
const titles = new Set();
const descriptions = new Set();
for (const route of routes) {
  const html = await readFile(resolve(out, `.${route}`, 'index.html'), 'utf8');
  assert(!/\{\{[A-Z_]+\}\}/.test(html), `Unresolved template in ${route}`);
  const doc = new JSDOM(html).window.document;
  documents.set(route, doc);
  assert.equal(doc.documentElement.lang, 'en');
  assert.equal(doc.querySelectorAll('h1').length, 1, `One h1 in ${route}`);
  assert.equal(doc.querySelector('link[rel="canonical"]').href, `${origin}${route}`);
  assert.equal(doc.querySelector('meta[property="og:url"]').content, `${origin}${route}`);
  assert.equal(doc.querySelector('meta[property="og:image"]').content, `${origin}/assets/og.png`);
  const description = doc.querySelector('meta[name="description"]').content;
  assert(description.length > 50 && description.length < 200);
  assert(!titles.has(doc.title), `Duplicate title in ${route}`);
  assert(!descriptions.has(description), `Duplicate description in ${route}`);
  titles.add(doc.title);
  descriptions.add(description);
  const schema = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent);
  assert.equal(schema['@type'], 'SoftwareApplication');
  assert.equal(schema.name, '@swiftlysingh/excalidraw-cli');
  for (const img of doc.querySelectorAll('img')) {
    assert(img.hasAttribute('alt'), `Image missing alt in ${route}`);
    assert(img.width > 0 && img.height > 0, `Image missing dimensions in ${route}`);
  }
  for (const pre of doc.querySelectorAll('pre')) assert.equal(pre.tabIndex, 0);
}
let links = 0;
for (const [route, doc] of documents) {
  for (const node of doc.querySelectorAll('[href], [src], [data-demo-src]')) {
    const href =
      node.getAttribute('href') ?? node.getAttribute('src') ?? node.getAttribute('data-demo-src');
    if (/^(https?:|data:)/.test(href)) continue;
    const url = new URL(href, `${origin}${route}`);
    const path = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname;
    const info = await stat(resolve(out, `.${path}`)).catch(() => null);
    assert(info?.isFile(), `Broken local link ${href} in ${route}`);
    if (url.hash && documents.has(url.pathname)) {
      assert(
        documents.get(url.pathname).getElementById(url.hash.slice(1)),
        `Broken anchor ${href}`
      );
    }
    links++;
  }
}
const gallery = documents.get('/examples/');
assert.equal(gallery.querySelectorAll('.example').length, 4);
for (const link of gallery.querySelectorAll('a[download][href$=".excalidraw"]')) {
  const scene = JSON.parse(await readFile(resolve(out, `.${link.getAttribute('href')}`), 'utf8'));
  assert.equal(scene.type, 'excalidraw');
  assert(scene.elements.length > 0);
  assert.equal(scene.source, 'https://github.com/swiftlysingh/excalidraw-cli');
}
const og = await readFile(resolve(out, 'assets/og.png'));
assert.equal(og.subarray(1, 4).toString(), 'PNG');
assert.equal(og.readUInt32BE(16), 1200);
assert.equal(og.readUInt32BE(20), 630);
assert.equal((await readFile(resolve(out, 'CNAME'), 'utf8')).trim(), new URL(origin).hostname);
const sitemap = new JSDOM(await readFile(resolve(out, 'sitemap.xml'), 'utf8'), {
  contentType: 'text/xml',
}).window.document;
assert.deepEqual(
  [...sitemap.querySelectorAll('loc')].map((node) => node.textContent).sort(),
  routes.map((route) => origin + route).sort()
);
assert((await readFile(resolve(out, 'robots.txt'), 'utf8')).includes(`${origin}/sitemap.xml`));
console.log(
  `Validated ${routes.length} pages, ${links} local links/assets, gallery downloads, SEO, and 1200x630 OG image`
);
