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
  `${url}?utm_source=excalidraw-cli-site&utm_medium=referral&utm_campaign=evergreen`;
const code = (text) =>
  `<div class="code-block"><button type="button" class="copy" aria-live="polite" hidden>Copy</button><pre tabindex="0"><code>${escape(text.trim())}</code></pre></div>`;

await rm(out, { recursive: true, force: true });
for (const dir of ['assets', 'examples']) await mkdir(resolve(out, dir), { recursive: true });
for (const name of ['styles.css', 'site.js', 'favicon.svg', 'CNAME']) {
  await cp(resolve(site, name), resolve(out, name));
}
const posthogKey = process.env.POSTHOG_PROJECT_KEY?.trim();
const posthogHost = process.env.POSTHOG_HOST?.trim();
const analyticsPath = resolve(site, 'analytics.js');
const analyticsOutput = resolve(out, 'analytics.js');
if (posthogKey) {
  let analytics = await readFile(analyticsPath, 'utf8');
  analytics = analytics.replace(
    "const POSTHOG_PROJECT_KEY = '';",
    () => `const POSTHOG_PROJECT_KEY = ${JSON.stringify(posthogKey)};`
  );
  if (posthogHost) {
    analytics = analytics.replace(
      /^const POSTHOG_HOST = .*;$/m,
      () => `const POSTHOG_HOST = ${JSON.stringify(posthogHost)};`
    );
  }
  await writeFile(analyticsOutput, analytics);
} else {
  await cp(analyticsPath, analyticsOutput);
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

async function generate(slug, source, title, description, sourcePath) {
  const sceneJSON = await createFlowchartFromDSL(source);
  const scene = JSON.parse(sceneJSON);
  const svg = await convertToSVG(scene, { padding: 32 });
  const files = {
    [`${slug}.dsl`]: source,
    [`${slug}.excalidraw`]: sceneJSON,
    [`${slug}.png`]: await convertToPNG(scene, { padding: 32, scale: 1.5 }),
    [`${slug}.svg`]: svg,
  };
  for (const [name, content] of Object.entries(files)) {
    await writeFile(resolve(out, 'examples', name), content);
  }
  const [width, height] = svg
    .match(/^<svg[^>]* viewBox="0 0 ([\d.]+) ([\d.]+)"/)
    .slice(1)
    .map((size) => Math.round(Number(size)));
  return { slug, source, title, description, sourcePath, width, height };
}
function downloads(example) {
  return `<p class="downloads muted">Download: <a href="/examples/${example.slug}.excalidraw" download>.excalidraw</a><a href="/examples/${example.slug}.png" download>PNG</a><a href="/examples/${example.slug}.svg" download>SVG</a><a href="/examples/${example.slug}.dsl" download>DSL</a></p>`;
}
// Each diagram links to its full-size file, since wide ones shrink to fit the column.
// Tall diagrams are capped in the width/height attributes rather than in CSS, so the
// browser reserves the final box before the image loads and the page does not shift.
const MAX_DIAGRAM_HEIGHT = 560;
const figure = ({ href, width, height, alt, caption = '', dark = false, loading = 'lazy' }) => {
  const scale = Math.min(1, MAX_DIAGRAM_HEIGHT / height);
  return `<figure class="diagram${dark ? ' dark' : ''}"><a href="${href}"><img src="${href}" width="${Math.round(width * scale)}" height="${Math.round(height * scale)}" alt="${escape(alt)}" loading="${loading}" decoding="async"></a>${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
};
const diagram = (example, loading) =>
  figure({ href: `/examples/${example.slug}.svg`, alt: example.description, loading, ...example });
const gallery = examples
  .map(
    (example) =>
      `<section class="example" id="${example.slug}"><h3>${example.title}</h3><p>${example.description} Source: <a href="${repo}/blob/main/${example.sourcePath}">${example.slug}.dsl</a>.</p>${code(example.source)}${diagram(example)}${downloads(example)}</section>`
  )
  .join('\n');

const featured = [
  {
    file: 'ios-app-architecture.png',
    title: 'iOS app architecture',
    width: 1501,
    height: 190,
    alt: 'An iOS app architecture, from a SwiftUI view and ViewModel through Core Data and an API service to a remote database',
    caption: 'A SwiftUI view and ViewModel talking to Core Data and an API service.',
  },
  {
    file: 'leetcode.png',
    title: 'LeetCode problem-solving flow',
    width: 1212,
    height: 1769,
    dark: true,
    alt: 'A LeetCode problem-solving flow, from reading the problem through tests, debugging, and submit',
    caption:
      'From reading the problem through tests, debugging, and submit, exported in dark mode.',
  },
  {
    file: 'up.png',
    title: 'Simple flow',
    width: 138,
    height: 364,
    alt: 'A short three-node flow with Input, Process, and Result',
    caption: 'Input, Process, and Result.',
  },
]
  .map(({ file, title, caption, ...rest }) =>
    figure({
      href: `/assets/${file}`,
      caption: `<strong>${title}.</strong> ${caption}`,
      ...rest,
    })
  )
  .join('\n');
const recordingCommands = [
  'excalidraw-cli create architecture.dsl -o out.excalidraw',
  'excalidraw-cli convert out.excalidraw --format png',
];
const tokens = {
  INSTALL: code('npx skills add swiftlysingh/excalidraw-cli'),
  ONCE: code(
    'npx --yes @swiftlysingh/excalidraw-cli create --inline "(Start) -> [Process] -> {Decision?}" -o flow.excalidraw'
  ),
  BREW: code('brew install swiftlysingh/tap/excalidraw-cli'),
  EXPORT: code('npx --yes @swiftlysingh/excalidraw-cli convert flow.excalidraw --format png'),
  GEMINI: code('gemini extensions install https://github.com/swiftlysingh/excalidraw-cli'),
  PLUGIN: code(
    '/plugin marketplace add swiftlysingh/excalidraw-cli\n/plugin install excalidraw-cli@excalidraw-cli'
  ),
  PROMPT: code(
    'Draw the architecture of this repo as an Excalidraw diagram.\nWrite a .excalidraw file I can edit, and export a PNG preview.'
  ),
  ARCHITECTURE_SOURCE: code(architectureSource),
  ARCHITECTURE_DIAGRAM: diagram(architecture),
  ARCHITECTURE_LINES: String(architectureSource.trim().split('\n').length),
  ARCHITECTURE_DOWNLOADS: downloads(architecture),
  COMMANDS: code(
    'excalidraw-cli create architecture.dsl -o architecture.excalidraw\nexcalidraw-cli convert architecture.excalidraw --format png'
  ),
  GALLERY_COMMANDS: code(
    'excalidraw-cli create retry-pattern.dsl -o retry-pattern.excalidraw\nexcalidraw-cli convert retry-pattern.excalidraw --format png'
  ),
  RECORDING_COMMANDS: code(recordingCommands.join('\n')),
  NPX: code(
    'npx --yes @swiftlysingh/excalidraw-cli create --inline "(Start) -> [Process] -> {Decision?}" -o flow.excalidraw\nnpx --yes @swiftlysingh/excalidraw-cli convert flow.excalidraw --format png'
  ),
  DOT: code(
    `excalidraw-cli create --format dot --inline 'digraph { A [label="Start"]; B [label="Process"]; A -> B; }' -o flow.excalidraw`
  ),
  // A closed <details> keeps the lazy GIF from loading or looping until someone opens it.
  DEMO: `<details class="recording"><summary>Watch the recording (12-second GIF)</summary><img src="/assets/demo.gif" width="1200" height="800" loading="lazy" alt="This repository's src/ turned into an architecture diagram with excalidraw-cli"><p class="muted">A recorded terminal session, not a live agent run. The CLI turns this repo's <code>src/</code> into an architecture diagram.</p></details>`,
  FEATURED: featured,
  GALLERY: gallery,
  GUIDE: guide,
  GITHUB: campaign(repo),
  NPM: campaign('https://www.npmjs.com/package/@swiftlysingh/excalidraw-cli'),
};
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
    author: {
      '@type': 'Person',
      name: 'Pushpinder Singh',
      url: 'https://swifti.ng',
      sameAs: ['https://github.com/swiftlysingh', 'https://x.com/swiftlysingh'],
    },
    publisher: {
      '@type': 'Organization',
      name: 'Promptside Studio',
      url: 'https://promptside.studio',
    },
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
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(page.title)}</title><meta name="description" content="${escape(page.description)}"><link rel="canonical" href="${origin}${page.path}"><meta property="og:type" content="${page.path === guide ? 'article' : 'website'}"><meta property="og:title" content="${escape(page.title)}"><meta property="og:description" content="${escape(page.description)}"><meta property="og:url" content="${origin}${page.path}"><meta property="og:site_name" content="excalidraw-cli by Promptside Studio"><meta property="og:image" content="${origin}/assets/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Draw Excalidraw diagrams from Claude Code or Cursor"><meta name="twitter:card" content="summary_large_image"><meta name="color-scheme" content="light dark"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/styles.css"><script type="application/ld+json">${JSON.stringify(jsonLD)}</script><script src="/site.js" defer></script><script src="/analytics.js" defer></script></head>
<body><a class="skip" href="#main">Skip to content</a><header class="site-header"><div class="wrap"><a class="brand" href="/">excalidraw-cli</a><nav aria-label="Main navigation">${navLink(page, '/', 'Docs')}${navLink(page, guide, 'Guide')}${navLink(page, '/examples/', 'Examples')}<a href="${tokens.GITHUB}">GitHub</a></nav></div></header>
<main id="main" class="wrap">${body}</main>
<footer class="site-footer"><div class="wrap"><p>Made by <a href="${campaign('https://swifti.ng/')}">Pushpinder Singh</a> at <a href="${campaign('https://promptside.studio/')}">Promptside Studio</a>. Also built <a href="${campaign('https://holder.promptside.studio/')}">Holder</a> and <a href="${campaign('https://retrobudget.app/')}">RetroBudget</a>. Independent project, not affiliated with Excalidraw.</p><nav aria-label="Project links"><a href="${tokens.GITHUB}">Source on GitHub</a><a href="${tokens.NPM}">Package on npm</a><a href="${repo}/blob/main/LICENSE">MIT license</a></nav></div></footer></body></html>`;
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
const og = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630"><rect width="1200" height="630" fill="#ffffff"/><g font-family="Helvetica Neue, Helvetica, Arial, DejaVu Sans, sans-serif" fill="#1f2328"><text x="64" y="100" font-size="30" font-weight="bold">excalidraw-cli</text><text x="64" y="168" font-size="50" font-weight="bold">Draw Excalidraw diagrams</text><text x="64" y="228" font-size="50" font-weight="bold">from Claude Code or Cursor</text></g><rect x="40" y="270" width="1120" height="320" rx="8" fill="#ffffff" stroke="#d1d9e0" stroke-width="2"/><image x="70" y="280" width="1060" height="300" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,${ogDiagram.toString('base64')}"/></svg>`;
await writeFile(resolve(out, 'assets/og.png'), new Resvg(og).render().asPng());
console.log(
  `Built ${pages.length} pages and ${examples.length + 1} generated examples in site/dist`
);
