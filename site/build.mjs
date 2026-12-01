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
// Every generated diagram renders at the same scale, so labels match in size across the site.
const DIAGRAM_SCALE = 0.7;
const escape = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const campaign = (url) =>
  `${url}?utm_source=excalidraw-cli-site&utm_medium=referral&utm_campaign=launch-dec-2026`;
const copyButton = '<button type="button" class="copy" aria-live="polite" hidden>Copy</button>';
const code = (text, label, variant = '') =>
  `<div class="code-block${variant ? ` ${variant}` : ''}"><div class="code-label"><span>${escape(label)}</span>${copyButton}</div><pre tabindex="0"><code>${escape(text.trim())}</code></pre></div>`;
const dslNode = /(\[\[[^\]]*\]\]|\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|&quot;.*?&quot;|--?&gt;)/g;
function highlightLine(line) {
  if (/^\s*#/.test(line)) return `<span class="tok-comment">${line}</span>`;
  if (/^\s*@/.test(line)) return `<span class="tok-directive">${line}</span>`;
  return line.replace(dslNode, (token) => {
    if (token.endsWith('&gt;')) return `<span class="tok-arrow">${token}</span>`;
    if (token.startsWith('&quot;')) return `<span class="tok-label">${token}</span>`;
    const open = token.startsWith('[[') ? 2 : 1;
    return `<span class="tok-shape">${token.slice(0, open)}</span>${token.slice(open, -open)}<span class="tok-shape">${token.slice(-open)}</span>`;
  });
}
// Brackets are highlighted because they pick the shape: (ellipse), [box], {diamond}, [[database]].
const dsl = (source, label) =>
  `<div class="code-block dsl"><div class="code-label"><span>${escape(label)}</span>${copyButton}</div><pre tabindex="0"><code>${escape(
    source.trim()
  )
    .split('\n')
    .map((line) => `<span class="line">${highlightLine(line)}</span>`)
    .join('\n')}</code></pre></div>`;

await rm(out, { recursive: true, force: true });
for (const dir of ['assets', 'examples', 'fonts'])
  await mkdir(resolve(out, dir), { recursive: true });
for (const name of ['styles.css', 'site.js', 'analytics.js', 'favicon.svg', 'CNAME']) {
  await cp(resolve(site, name), resolve(out, name));
}
for (const name of ['recursive.woff2', 'OFL.txt']) {
  await cp(resolve(site, 'fonts', name), resolve(out, 'fonts', name));
}
for (const name of ['ios-app-architecture.png', 'leetcode.png', 'up.png']) {
  await cp(resolve(root, 'assets', name), resolve(out, 'assets', name));
}
await cp(resolve(root, 'docs/demo.gif'), resolve(out, 'assets/demo.gif'));

const details = {
  'api-flow': {
    title: 'API request with caching',
    description:
      'An API gateway checks the cache, calls a service on a miss, and returns a response.',
  },
  'decision-tree': {
    title: 'Input validation',
    description: 'Validate an input, then follow the success or error branch.',
  },
  'retry-pattern': {
    title: 'Retry with backoff',
    description: 'Retry an operation with backoff until it succeeds or reaches the retry limit.',
  },
  'simple-flow': {
    title: 'A simple process',
    description: 'A small linear process, from initialization to completion.',
  },
};
const examples = [];
const exampleDir = resolve(root, 'skills/excalidraw-cli/examples');
for (const name of (await readdir(exampleDir)).filter((name) => name.endsWith('.dsl')).sort()) {
  const slug = name.slice(0, -4);
  const source = await readFile(resolve(exampleDir, name), 'utf8');
  const { title = slug, description = 'A DSL example from the repository.' } = details[slug] ?? {};
  examples.push(
    await generate(slug, source, title, description, `skills/excalidraw-cli/examples/${name}`)
  );
}
const architectureSource = await readFile(resolve(site, 'content/architecture.dsl'), 'utf8');
const architecture = await generate(
  'architecture',
  architectureSource,
  'This repository’s architecture',
  'CLI and API feed DSL, JSON, and DOT parsers, then ELK layout, the generator, and an editable .excalidraw file with PNG and SVG exports.',
  'site/content/architecture.dsl'
);
const retry = examples.find((example) => example.slug === 'retry-pattern');

async function generate(slug, source, title, description, sourcePath) {
  const sceneJSON = await createFlowchartFromDSL(source);
  const scene = JSON.parse(sceneJSON);
  // Transparent display copies let the page's paper show through in light and dark mode.
  const light = await convertToSVG(scene, { padding: 24, exportBackground: false });
  const files = {
    [`${slug}.dsl`]: source,
    [`${slug}.excalidraw`]: sceneJSON,
    [`${slug}.png`]: await convertToPNG(scene, { padding: 32, scale: 1.5 }),
    [`${slug}.svg`]: await convertToSVG(scene, { padding: 32 }),
    [`${slug}-light.svg`]: light,
    [`${slug}-dark.svg`]: await convertToSVG(scene, {
      padding: 24,
      exportBackground: false,
      dark: true,
    }),
  };
  for (const [name, content] of Object.entries(files)) {
    await writeFile(resolve(out, 'examples', name), content);
  }
  const [width, height] = light
    .match(/^<svg[^>]* viewBox="0 0 ([\d.]+) ([\d.]+)"/)
    .slice(1)
    .map((size) => Math.round(Number(size) * DIAGRAM_SCALE));
  return { slug, source, title, description, sourcePath, width, height };
}
function downloads(example) {
  return `<p class="downloads"><span>Download</span><a href="/examples/${example.slug}.excalidraw" download>Editable .excalidraw</a><a href="/examples/${example.slug}.png" download>PNG</a><a href="/examples/${example.slug}.svg" download>SVG</a><a href="/examples/${example.slug}.dsl" download>DSL source</a></p>`;
}
const isWide = (example) => example.width > example.height * 1.6;
function diagram(example, loading = 'lazy') {
  const picture = `<picture><source srcset="/examples/${example.slug}-dark.svg" media="(prefers-color-scheme: dark)"><img src="/examples/${example.slug}-light.svg" width="${example.width}" height="${example.height}" alt="${escape(example.description)}" loading="${loading}" decoding="async"></picture>`;
  // Wide diagrams scroll sideways on phones instead of shrinking their labels below legibility.
  return isWide(example)
    ? `<div class="sheet sheet-wide" tabindex="0" role="group" aria-label="${escape(example.title)}, scrolls sideways on small screens">${picture}</div>`
    : `<div class="sheet">${picture}</div>`;
}
const gallery = examples
  .map(
    (example) =>
      `<article class="source-example${isWide(example) ? ' is-wide' : ''}" id="${example.slug}"><div class="example-text"><h3>${example.title}</h3><p>${example.description}</p>${downloads(example)}<p class="example-origin"><a href="${repo}/blob/main/${example.sourcePath}">View ${example.slug}.dsl on GitHub</a></p></div>${dsl(example.source, `${example.slug}.dsl`)}${diagram(example)}</article>`
  )
  .join('\n');

const featured = [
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
  {
    slug: 'simple',
    file: 'up.png',
    title: 'Simple flow',
    width: 130,
    height: 360,
    alt: 'A short three-node flow with Input, Process, and Result',
    caption: 'A short three-node flow: Input, Process, and Result.',
  },
]
  .map(
    (example) =>
      `<figure class="featured-example featured-${example.slug}"><a class="sheet sheet-plain" href="/assets/${example.file}" aria-label="View full-size ${escape(example.title)}"><img src="/assets/${example.file}" width="${example.width}" height="${example.height}" alt="${escape(example.alt)}" loading="lazy" decoding="async"></a><figcaption><strong>${example.title}</strong> ${example.caption}</figcaption></figure>`
  )
  .join('\n');
const recordingCommands = [
  'excalidraw-cli create architecture.dsl -o out.excalidraw',
  'excalidraw-cli convert out.excalidraw --format png',
];
const tokens = {
  INSTALL: code(
    'npx skills add swiftlysingh/excalidraw-cli',
    'Agent skill for Claude Code, Cursor, or Codex',
    'primary'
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
  ARCHITECTURE_SOURCE: dsl(architectureSource, 'architecture.dsl'),
  ARCHITECTURE_DIAGRAM: diagram(architecture),
  ARCHITECTURE_HERO: diagram(architecture, 'eager'),
  ARCHITECTURE_LINES: String(architectureSource.trim().split('\n').length),
  ARCHITECTURE_DOWNLOADS: downloads(architecture),
  RETRY_SOURCE: dsl(retry.source, 'retry-pattern.dsl'),
  RETRY_DIAGRAM: diagram(retry),
  RETRY_DOWNLOADS: downloads(retry),
  COMMANDS: code(
    'excalidraw-cli create architecture.dsl -o architecture.excalidraw\nexcalidraw-cli convert architecture.excalidraw --format png',
    'Create, then export'
  ),
  GALLERY_COMMANDS: code(
    'excalidraw-cli create retry-pattern.dsl -o retry-pattern.excalidraw\nexcalidraw-cli convert retry-pattern.excalidraw --format png',
    'Create, then export'
  ),
  RECORDING_COMMANDS: code(recordingCommands.join('\n'), 'Commands in the recording'),
  NPX: code(
    'npx --yes @swiftlysingh/excalidraw-cli create --inline "(Start) -> [Process] -> {Decision?}" -o flow.excalidraw\nnpx --yes @swiftlysingh/excalidraw-cli convert flow.excalidraw --format png',
    'No install'
  ),
  DOT: code(
    `excalidraw-cli create --format dot --inline 'digraph { A [label="Start"]; B [label="Process"]; A -> B; }' -o flow.excalidraw`,
    'Graphviz DOT input'
  ),
  // The 12-second GIF only loads when someone presses Play, and Stop unloads it.
  DEMO: `<figure class="recording"><div class="terminal"><div class="terminal-bar"><span>Recorded terminal session</span><span>12 seconds</span></div><div class="terminal-screen"><div class="terminal-poster" aria-hidden="true">${recordingCommands.map((line) => `<span>$</span> ${escape(line)}`).join('\n')}</div><img hidden data-demo-src="/assets/demo.gif" width="1200" height="800" alt="This repository's src/ turned into an architecture diagram with excalidraw-cli"><button type="button" class="play" hidden>Play the recording</button></div></div><figcaption>A recorded terminal session, not a live agent run. The CLI turns this repo's <code>src/</code> into an architecture diagram. <a href="/assets/demo.gif">Open the GIF</a></figcaption></figure>`,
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
const navLink = (page, path, label) =>
  `<a href="${path}"${page.path === path ? ' aria-current="page"' : ''}>${label}</a>`;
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
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(page.title)}</title><meta name="description" content="${escape(page.description)}"><link rel="canonical" href="${origin}${page.path}"><meta property="og:type" content="${page.path === guide ? 'article' : 'website'}"><meta property="og:title" content="${escape(page.title)}"><meta property="og:description" content="${escape(page.description)}"><meta property="og:url" content="${origin}${page.path}"><meta property="og:site_name" content="excalidraw-cli by Promptside Studio"><meta property="og:image" content="${origin}/assets/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Draw Excalidraw diagrams from Claude Code or Cursor"><meta name="twitter:card" content="summary_large_image"><meta name="color-scheme" content="light dark"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="preload" href="/fonts/recursive.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/styles.css"><script type="application/ld+json">${JSON.stringify(jsonLD)}</script><script src="/site.js" defer></script><script src="/analytics.js" defer></script></head>
<body><a class="skip" href="#main">Skip to content</a><header class="site-header wrap"><a class="brand" href="/" aria-label="excalidraw-cli home">${brandIcon}<span>excalidraw-cli</span></a><nav aria-label="Main navigation">${navLink(page, guide, 'Guide')}${navLink(page, '/examples/', 'Examples')}<a href="${tokens.GITHUB}">GitHub</a></nav></header>
<main id="main">${body}</main>
<footer class="site-footer wrap"><p>Made by <a href="https://promptside.studio/?utm_source=excalidraw-cli-site&utm_medium=referral&utm_campaign=launch-dec-2026">Pushpinder at Promptside Studio</a>. Independent project, not affiliated with Excalidraw.</p><nav aria-label="Project links"><a href="${tokens.GITHUB}">Source on GitHub</a><a href="${tokens.NPM}">Package on npm</a><a href="${repo}/blob/main/LICENSE">MIT license</a></nav></footer></body></html>`;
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
const ogDiagram = await convertToPNG(
  JSON.parse(await readFile(resolve(out, 'examples/architecture.excalidraw'), 'utf8')),
  { padding: 16, scale: 1 }
);
const og = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630"><rect width="1200" height="630" fill="#191a2c"/><g font-family="Helvetica Neue, Helvetica, Arial, DejaVu Sans, sans-serif" font-weight="bold"><rect x="64" y="58" width="34" height="34" rx="8" fill="#ffe266"/><text x="112" y="85" font-size="28" fill="#e8ecf6">excalidraw-cli</text><text x="64" y="168" font-size="52" fill="#ffffff">Draw Excalidraw diagrams</text><text x="64" y="230" font-size="52" fill="#ffffff">from Claude Code or Cursor</text></g><rect x="40" y="270" width="1120" height="320" rx="10" fill="#ffffff"/><image x="70" y="280" width="1060" height="300" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,${ogDiagram.toString('base64')}"/></svg>`;
await writeFile(resolve(out, 'assets/og.png'), new Resvg(og).render().asPng());
console.log(
  `Built ${pages.length} pages and ${examples.length + 1} generated examples in site/dist`
);
