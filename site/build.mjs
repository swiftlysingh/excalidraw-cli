import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { createFlowchartFromDSL, convertToPNG, convertToSVG } from '../dist/index.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const site = resolve(root, 'site');
const out = resolve(site, 'dist');
const origin = 'https://excalidraw-cli.promptside.studio';
const repo = 'https://github.com/swiftlysingh/excalidraw-cli';
const guide = '/guides/claude-code-cursor-architecture-diagrams/';
const escape = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const campaign = (url) =>
  `${url}?utm_source=excalidraw-cli-site&utm_medium=referral&utm_campaign=launch-dec-2026`;
const raw = 'https://raw.githubusercontent.com/swiftlysingh/excalidraw-cli/main';
const code = (text, label) =>
  `<div class="code-block"><div class="code-label"><span>${escape(label)}</span><button type="button" class="copy" aria-live="polite" hidden>Copy</button></div><pre tabindex="0"><code>${escape(text.trim())}</code></pre></div>`;

await rm(out, { recursive: true, force: true });
await mkdir(resolve(out, 'assets'), { recursive: true });
await mkdir(resolve(out, 'examples'), { recursive: true });
for (const name of ['styles.css', 'site.js', 'analytics.js', 'favicon.svg', 'CNAME']) {
  await cp(resolve(site, name), resolve(out, name));
}

const descriptions = {
  'api-flow': 'An API gateway checks the cache, calls a service on a miss, and returns a response.',
  'decision-tree': 'Validate an input, then follow the success or error branch.',
  'retry-pattern': 'Retry an operation with backoff until it succeeds or reaches the retry limit.',
  'simple-flow': 'A small linear process, from initialization to completion.',
};
const titles = {
  'api-flow': 'API request with caching',
  'decision-tree': 'Input validation',
  'retry-pattern': 'Retry with backoff',
  'simple-flow': 'A simple process',
};
const examples = [];
const exampleDir = resolve(root, 'skills/excalidraw-cli/examples');
for (const name of (await readdir(exampleDir)).filter((name) => name.endsWith('.dsl')).sort()) {
  const slug = name.slice(0, -4);
  const source = await readFile(resolve(exampleDir, name), 'utf8');
  examples.push(
    await generate(
      slug,
      source,
      titles[slug] ?? slug,
      descriptions[slug] ?? 'A DSL example from the repository.',
      `skills/excalidraw-cli/examples/${name}`
    )
  );
}
const architectureSource = await readFile(resolve(site, 'content/architecture.dsl'), 'utf8');
const architecture = await generate(
  'architecture',
  architectureSource,
  'This repository’s architecture',
  'CLI and API feed parsers, layout, and a generator with editable Excalidraw and image outputs.',
  'site/content/architecture.dsl'
);

async function generate(slug, source, title, description, sourcePath) {
  const sceneJSON = await createFlowchartFromDSL(source);
  const scene = JSON.parse(sceneJSON);
  const png = await convertToPNG(scene, { padding: 32, scale: 1.5 });
  const svg = await convertToSVG(scene, { padding: 32 });
  await writeFile(resolve(out, `examples/${slug}.dsl`), source);
  await writeFile(resolve(out, `examples/${slug}.excalidraw`), sceneJSON);
  await writeFile(resolve(out, `examples/${slug}.png`), png);
  await writeFile(resolve(out, `examples/${slug}.svg`), svg);
  return { slug, source, title, description, sourcePath };
}
function downloads(example) {
  return `<div class="downloads"><a href="/examples/${example.slug}.excalidraw" download>Editable file</a><a href="/examples/${example.slug}.png" download>PNG</a><a href="/examples/${example.slug}.svg" download>SVG</a><a href="/examples/${example.slug}.dsl" download>DSL source</a></div>`;
}
const gallery = examples
  .map(
    (example) =>
      `<article class="source-example" id="${example.slug}"><div class="example-body"><h2>${example.title}</h2><p>${example.description}</p>${downloads(example)}<details><summary>Source and command</summary><p><a href="${repo}/blob/main/${example.sourcePath}">View the original in GitHub</a></p>${code(example.source, `${example.slug}.dsl`)}${code(`excalidraw-cli create ${example.slug}.dsl -o ${example.slug}.excalidraw\nexcalidraw-cli convert ${example.slug}.excalidraw --format png`, 'Terminal')}</details></div></article>`
  )
  .join('\n');

const featured = [
  {
    slug: 'simple',
    file: 'up.png',
    title: 'Simple flow',
    width: 130,
    height: 360,
    alt: 'A short three-node flow with Input, Process, and Result',
    caption: 'A short three-node flow: Input, Process, and Result.',
  },
  {
    slug: 'ios',
    file: 'ios-app-architecture.png',
    title: 'iOS app architecture',
    width: 1620,
    height: 230,
    alt: 'An iOS app architecture, from a SwiftUI view and ViewModel through Core Data and an API service to a remote database',
    caption:
      'A SwiftUI view and ViewModel talking to Core Data and an API service, then out to a remote database.',
  },
  {
    slug: 'leetcode',
    file: 'leetcode.png',
    title: 'LeetCode problem-solving flow',
    width: 1129,
    height: 1788,
    alt: 'A LeetCode problem-solving flow, from reading the problem through tests, debugging, and submit',
    caption: 'From reading the problem through tests, debugging, and submit.',
  },
]
  .map(
    (example) =>
      `<figure class="featured-example featured-${example.slug}"><h2>${example.title}</h2><a class="example-image" href="${raw}/assets/${example.file}" aria-label="View full-size ${escape(example.title)}"><img src="${raw}/assets/${example.file}" width="${example.width}" height="${example.height}" alt="${escape(example.alt)}" loading="lazy" decoding="async"></a><figcaption>${example.caption}</figcaption></figure>`
  )
  .join('\n');
const tokens = {
  INSTALL: code(
    'npx skills add swiftlysingh/excalidraw-cli',
    'Agent skill for Claude Code, Cursor, or Codex'
  ),
  ONCE: code(
    'npx --yes @swiftlysingh/excalidraw-cli create --inline "(Start) -> [Process] -> {Decision?}" -o flow.excalidraw',
    'Run once with npx'
  ),
  BREW: code('brew install swiftlysingh/tap/excalidraw-cli', 'Install with Homebrew'),
  EXPORT: code(
    'npx --yes @swiftlysingh/excalidraw-cli convert flow.excalidraw --format png',
    'Export a PNG without a global install'
  ),
  GEMINI: code(
    'gemini extensions install https://github.com/swiftlysingh/excalidraw-cli',
    'Terminal'
  ),
  PLUGIN: code(
    '/plugin marketplace add swiftlysingh/excalidraw-cli\n/plugin install excalidraw-cli@excalidraw-cli',
    'Claude Code prompt'
  ),
  PROMPT: code(
    'Draw the architecture of this repo as an Excalidraw diagram.\nWrite a .excalidraw file I can edit, and export a PNG preview.',
    'Prompt for Claude Code or Cursor'
  ),
  ARCHITECTURE_SOURCE: code(architectureSource, 'architecture.dsl'),
  ARCHITECTURE_DOWNLOADS: downloads(architecture),
  COMMANDS: code(
    'excalidraw-cli create architecture.dsl -o architecture.excalidraw\nexcalidraw-cli convert architecture.excalidraw --format png',
    'Create, then export'
  ),
  RECORDING_COMMANDS: code(
    'excalidraw-cli create architecture.dsl -o out.excalidraw\nexcalidraw-cli convert out.excalidraw --format png',
    'Commands in the recording'
  ),
  NPX: code(
    'npx --yes @swiftlysingh/excalidraw-cli create --inline "(Start) -> [Process] -> {Decision?}" -o flow.excalidraw\nnpx --yes @swiftlysingh/excalidraw-cli convert flow.excalidraw --format png',
    'No install'
  ),
  DOT: code(
    `excalidraw-cli create --format dot --inline 'digraph { A [label="Start"]; B [label="Process"]; A -> B; }' -o flow.excalidraw`,
    'Graphviz DOT input'
  ),
  DEMO: `<figure class="demo"><details class="terminal-demo"><summary>Play the recorded terminal session</summary><img data-demo-src="${raw}/docs/demo.gif" width="1200" height="800" alt="This repository's src/ turned into an architecture diagram with excalidraw-cli" loading="lazy"><p><a href="${raw}/docs/demo.gif">Open the recording</a></p></details><figcaption>A recorded terminal session. The CLI turns this repo's <code>src/</code> into an architecture diagram.</figcaption></figure>`,
  FEATURED: featured,
  GALLERY: gallery,
  GUIDE: guide,
  GITHUB: campaign(repo),
  NPM: campaign('https://www.npmjs.com/package/@swiftlysingh/excalidraw-cli'),
};
const brandIcon = (await readFile(resolve(site, 'favicon.svg'), 'utf8')).replace(
  '<svg',
  '<svg class="brand-icon" aria-hidden="true" focusable="false"'
);
const pages = [
  {
    path: '/',
    file: 'home.html',
    title: 'Draw Excalidraw diagrams from Claude Code or Cursor',
    description:
      'Install the @swiftlysingh/excalidraw-cli skill and ask Claude Code or Cursor for a diagram. You get an editable .excalidraw file. This is not the official Excalidraw CLI.',
  },
  {
    path: guide,
    file: 'guide.html',
    title: 'Make Claude Code or Cursor draw architecture diagrams',
    description:
      'Install the excalidraw-cli skill in Claude Code or Cursor, use one prompt, and get an editable .excalidraw architecture diagram. Includes the commands, a worked example, and how this differs from the official CLI.',
  },
  {
    path: '/examples/',
    file: 'examples.html',
    title: 'Excalidraw architecture diagram examples',
    description:
      'Example diagrams generated with excalidraw-cli: a simple three-node flow, an iOS app architecture, and a LeetCode problem-solving flow.',
  },
];
for (const page of pages) {
  let body = await readFile(resolve(site, 'content', page.file), 'utf8');
  body = body.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
    if (!(key in tokens)) throw new Error(`Unknown content token: ${key}`);
    return tokens[key];
  });
  const jsonLD = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: '@swiftlysingh/excalidraw-cli',
    url: origin,
    description: pages[0].description,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'macOS, Linux, Windows',
    runtimePlatform: 'Node.js >=20.19.0',
    license: `${repo}/blob/main/LICENSE`,
    author: { '@type': 'Person', name: 'Pushpinder Singh', url: 'https://github.com/swiftlysingh' },
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    downloadUrl: 'https://www.npmjs.com/package/@swiftlysingh/excalidraw-cli',
    featureList: [
      'DSL, JSON, and Graphviz DOT input',
      'ELK auto-layout',
      'Editable Excalidraw files',
      'PNG and SVG export',
    ],
  };
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(page.title)}</title><meta name="description" content="${escape(page.description)}"><link rel="canonical" href="${origin}${page.path}"><meta property="og:type" content="${page.path === guide ? 'article' : 'website'}"><meta property="og:title" content="${escape(page.title)}"><meta property="og:description" content="${escape(page.description)}"><meta property="og:url" content="${origin}${page.path}"><meta property="og:site_name" content="excalidraw-cli by Promptside Studio"><meta property="og:image" content="${origin}/assets/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Draw Excalidraw diagrams from Claude Code or Cursor"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/styles.css"><script type="application/ld+json">${JSON.stringify(jsonLD)}</script><script src="/site.js" defer></script><script src="/analytics.js" defer></script></head>
<body><a class="skip" href="#main">Skip to content</a><header class="header"><a class="brand" href="/" aria-label="excalidraw-cli home">${brandIcon}excalidraw-cli</a><nav aria-label="Main navigation"><a href="/" ${page.path === '/' ? 'aria-current="page"' : ''}>Home</a><a href="${guide}" ${page.path === guide ? 'aria-current="page"' : ''}>Guide</a><a href="/examples/" ${page.path === '/examples/' ? 'aria-current="page"' : ''}>Examples</a><a href="${tokens.GITHUB}">GitHub</a></nav></header>
<main id="main">${body}</main>
<footer class="footer"><div><a class="brand" href="/">excalidraw-cli</a><p>Made by <a href="https://promptside.studio/?utm_source=excalidraw-cli-site&utm_medium=referral&utm_campaign=launch-dec-2026">Pushpinder at Promptside Studio</a>.</p></div><div><a href="${tokens.GITHUB}">Source on GitHub</a><a href="${tokens.NPM}">Package on npm</a><a href="${repo}/blob/main/LICENSE">MIT license</a></div><p class="independent">Independent project. Not affiliated with Excalidraw.</p></footer></body></html>`;
  const dir = resolve(out, `.${page.path}`);
  await mkdir(dir, { recursive: true });
  await writeFile(resolve(dir, 'index.html'), html);
}
await writeFile(resolve(out, '.nojekyll'), '');
await writeFile(
  resolve(out, 'robots.txt'),
  `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`
);
await writeFile(
  resolve(out, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map((page) => `<url><loc>${origin}${page.path}</loc></url>`).join('')}</urlset>\n`
);
const diagram = await readFile(resolve(root, 'assets/ios-app-architecture.png'));
const og = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630"><rect width="1200" height="630" fill="#f5f5fa"/><g font-family="Trebuchet MS, sans-serif" fill="#232331"><text x="60" y="90" font-size="28" font-weight="bold">excalidraw-cli</text><text x="60" y="190" font-size="54" font-weight="bold">Draw Excalidraw diagrams</text><text x="60" y="260" font-size="54" font-weight="bold">from Claude Code or Cursor</text><text x="60" y="320" font-size="26" fill="#545067">Editable files from DSL, JSON, or Graphviz DOT</text></g><rect x="40" y="370" width="1120" height="210" rx="14" fill="white"/><image x="60" y="390" width="1080" height="170" xlink:href="data:image/png;base64,${diagram.toString('base64')}"/><text x="60" y="610" font-family="sans-serif" font-size="18" fill="#545067">An independent package by Promptside Studio</text></svg>`;
await writeFile(resolve(out, 'assets/og.png'), new Resvg(og).render().asPng());
console.log(
  `Built ${pages.length} pages and ${examples.length + 1} generated examples in site/dist`
);
