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
const campaign = (url, content) =>
  `${url}?utm_source=excalidraw-cli.promptside.studio&utm_medium=website&utm_campaign=agent_diagrams&utm_content=${content}`;
const code = (text, label) =>
  `<div class="code-block"><div class="code-label"><span>${escape(label)}</span><button type="button" class="copy" aria-live="polite" hidden>Copy</button></div><pre tabindex="0"><code>${escape(text.trim())}</code></pre></div>`;

await rm(out, { recursive: true, force: true });
await mkdir(resolve(out, 'assets'), { recursive: true });
await mkdir(resolve(out, 'examples'), { recursive: true });
for (const name of ['styles.css', 'site.js', 'analytics.js', 'favicon.svg', 'CNAME']) {
  await cp(resolve(site, name), resolve(out, name));
}
await cp(resolve(root, 'docs/demo.gif'), resolve(out, 'assets/demo.gif'));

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
  'Web app with a background worker',
  'The API writes to a database and queues work for a background worker.',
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
  return {
    slug,
    source,
    title,
    description,
    sourcePath,
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
  };
}
function picture(example, className = '', eager = false) {
  return `<img class="${className}" src="/examples/${example.slug}.png" width="${example.width}" height="${example.height}" alt="${escape(example.description)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
}
function downloads(example) {
  return `<div class="downloads"><a href="/examples/${example.slug}.excalidraw" download>Editable file</a><a href="/examples/${example.slug}.png" download>PNG</a><a href="/examples/${example.slug}.svg" download>SVG</a><a href="/examples/${example.slug}.dsl" download>DSL source</a></div>`;
}
const gallery = examples
  .map(
    (example) =>
      `<article class="example" id="${example.slug}"><a class="example-image" href="/examples/${example.slug}.png" aria-label="View full-size ${escape(example.title)}">${picture(example)}</a><div class="example-body"><h2>${example.title}</h2><p>${example.description}</p>${downloads(example)}<details><summary>Source and command</summary><p><a href="${repo}/blob/main/${example.sourcePath}">View the original in GitHub</a></p>${code(example.source, `${example.slug}.dsl`)}${code(`excalidraw-cli create ${example.slug}.dsl -o ${example.slug}.excalidraw\nexcalidraw-cli convert ${example.slug}.excalidraw --format png`, 'Terminal')}</details></div></article>`
  )
  .join('\n');

const tokens = {
  INSTALL: code('npx skills add swiftlysingh/excalidraw-cli', 'Install the agent skill'),
  CLI_INSTALL: code('npm install -g @swiftlysingh/excalidraw-cli', 'Install the CLI'),
  PROMPT: code(
    'Use the excalidraw-cli skill to draw the architecture of this repo.\nRead the code first. Show the entry points, services, data stores,\nand background jobs. Label the connections. Save architecture.dsl,\narchitecture.excalidraw, and a PNG preview. Mark any assumptions.',
    'Try this prompt in Claude Code or Cursor'
  ),
  ARCHITECTURE_SOURCE: code(architectureSource, 'architecture.dsl'),
  ARCHITECTURE_IMAGE: picture(architecture, 'architecture-image', true),
  ARCHITECTURE_DOWNLOADS: downloads(architecture),
  COMMANDS: code(
    'excalidraw-cli parse architecture.dsl\nexcalidraw-cli create architecture.dsl -o architecture.excalidraw\nexcalidraw-cli convert architecture.excalidraw --format png --scale 2\nexcalidraw-cli convert architecture.excalidraw --format svg',
    'Create, then export'
  ),
  OTHER_FORMATS: code(
    'excalidraw-cli create graph.json -o graph.excalidraw\nexcalidraw-cli create graph.dot -o graph.excalidraw\n# For stdin or inline input, specify JSON or DOT explicitly:\ncat graph.dot | excalidraw-cli create --stdin --format dot -o graph.excalidraw',
    'JSON and Graphviz DOT'
  ),
  NPX: code(
    'npx --yes @swiftlysingh/excalidraw-cli create architecture.dsl -o architecture.excalidraw\nnpx --yes @swiftlysingh/excalidraw-cli convert architecture.excalidraw --format png',
    'Run without a global install'
  ),
  GALLERY: gallery,
  GUIDE: guide,
  GITHUB: campaign(repo, 'github'),
  NPM: campaign('https://www.npmjs.com/package/@swiftlysingh/excalidraw-cli', 'npm'),
};
const pages = [
  {
    path: '/',
    file: 'home.html',
    title: 'Text to Excalidraw diagrams for Claude Code and Cursor',
    description:
      'Give Claude Code or Cursor a skill to generate editable Excalidraw architecture diagrams from DSL, JSON, or Graphviz DOT. Auto-layout plus PNG and SVG export.',
  },
  {
    path: guide,
    file: 'guide.html',
    title: 'Make Claude Code or Cursor draw architecture diagrams with excalidraw-cli',
    description:
      'Install the excalidraw-cli agent skill, prompt Claude Code or Cursor, generate an architecture diagram from text, and edit it in Excalidraw. Includes a worked example.',
  },
  {
    path: '/examples/',
    file: 'examples.html',
    title: 'Editable Excalidraw examples from text: API flows, decisions, and retries',
    description:
      'Download real excalidraw-cli examples as editable Excalidraw files, DSL source, PNG, and SVG. Recreate API flows, decision trees, and retry loops with the CLI.',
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
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(page.title)}</title><meta name="description" content="${escape(page.description)}"><link rel="canonical" href="${origin}${page.path}"><meta property="og:type" content="${page.path === guide ? 'article' : 'website'}"><meta property="og:title" content="${escape(page.title)}"><meta property="og:description" content="${escape(page.description)}"><meta property="og:url" content="${origin}${page.path}"><meta property="og:site_name" content="excalidraw-cli by Promptside Studio"><meta property="og:image" content="${origin}/assets/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Text to editable Excalidraw diagrams for Claude Code and Cursor"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/styles.css"><script type="application/ld+json">${JSON.stringify(jsonLD)}</script><script src="/site.js" defer></script><script src="/analytics.js" defer></script></head>
<body><a class="skip" href="#main">Skip to content</a><header class="header"><a class="brand" href="/" aria-label="excalidraw-cli home"><img src="/favicon.svg" width="30" height="30" alt="">excalidraw-cli</a><nav aria-label="Main navigation"><a href="${guide}" ${page.path === guide ? 'aria-current="page"' : ''}>Guide</a><a href="/examples/" ${page.path === '/examples/' ? 'aria-current="page"' : ''}>Examples</a><a href="${tokens.GITHUB}">GitHub</a></nav></header>
<main id="main">${body}</main>
<footer class="footer"><div><a class="brand" href="/">excalidraw-cli</a><p>Made by <a href="https://promptside.studio/?utm_source=excalidraw-cli.promptside.studio&utm_medium=website&utm_campaign=agent_diagrams">Pushpinder at Promptside Studio</a>.</p></div><div><a href="${tokens.GITHUB}">Source on GitHub</a><a href="${tokens.NPM}">Package on npm</a><a href="${repo}/blob/main/LICENSE">MIT license</a></div><p class="independent">Independent project. Not affiliated with Excalidraw.</p></footer></body></html>`;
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
const diagram = await readFile(resolve(out, 'examples/architecture.png'));
const og = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630"><rect width="1200" height="630" fill="#f5f5fa"/><rect x="660" y="40" width="500" height="550" rx="20" fill="white"/><image x="675" y="60" width="470" height="510" xlink:href="data:image/png;base64,${diagram.toString('base64')}"/><g font-family="Trebuchet MS, sans-serif" fill="#232331"><text x="60" y="100" font-size="28" font-weight="bold">excalidraw-cli</text><text x="60" y="230" font-size="52" font-weight="bold">Ask your agent.</text><text x="60" y="300" font-size="52" font-weight="bold">Get an editable</text><text x="60" y="370" font-size="52" font-weight="bold">diagram.</text><text x="60" y="450" font-size="26" fill="#545067">Text to Excalidraw for</text><text x="60" y="490" font-size="26" fill="#545067">Claude Code and Cursor</text><text x="60" y="575" font-size="20" fill="#545067">An independent tool by Promptside Studio</text></g></svg>`;
await writeFile(resolve(out, 'assets/og.png'), new Resvg(og).render().asPng());
console.log(
  `Built ${pages.length} pages and ${examples.length + 1} generated examples in site/dist`
);
