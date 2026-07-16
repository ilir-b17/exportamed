/**
 * Post-build prerender step: renders every URL-addressable route with the SSR
 * bundle and writes a static dist/<route>/index.html with route-specific
 * <head> tags (title, description, Open Graph, canonical), so crawlers and
 * no-JS clients see the full page content. Run automatically from
 * `npm run build`. All copy below is lifted from the pages themselves.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://exportamed.com';

const ROUTES = [
  {
    path: '/',
    title: 'ExportaMed | European dental instruments for US practices',
    description:
      'CE-marked European dental burs, polishers and endodontic consumables for US practices, with import paperwork, customs and logistics handled end to end.',
    minChars: 5000,
  },
  {
    path: '/order',
    title: 'Direct Orders | ExportaMed',
    description:
      'Configure your order of dental burs, polishers and endodontic consumables and check out securely. Sample pricing for evaluation; pre-orders open Q4 2026. US shipping only.',
    minChars: 5000,
  },
  {
    path: '/privacy',
    title: 'Privacy Policy | ExportaMed',
    description:
      'How ExportaMed collects, uses and protects personal data submitted through this site, in accordance with the GDPR and applicable US federal and Illinois law.',
    minChars: 3000,
  },
  // Stripe checkout redirect targets: prerendered so they are never an empty
  // shell, but noindex and excluded from sitemap.xml — they are not content pages.
  {
    path: '/order/success',
    title: 'Order received | ExportaMed',
    description: 'Your order is confirmed and a receipt has been emailed to you.',
    noindex: true,
    minChars: 1000,
  },
  {
    path: '/order/cancelled',
    title: 'Checkout cancelled | ExportaMed',
    description: 'Checkout was cancelled. No payment was taken and you have not been charged.',
    noindex: true,
    minChars: 1000,
  },
];

const { render } = await import(
  pathToFileURL(path.join(root, 'dist-ssr', 'entry-server.js')).href
);

const template = readFileSync(path.join(root, 'dist', 'index.html'), 'utf8');
const mount = '<div id="root"></div>';
if (!template.includes(mount)) {
  throw new Error('dist/index.html has no empty <div id="root"></div> mount point.');
}

// Replace one head tag, failing loudly if the template no longer matches.
function replaceTag(html, pattern, replacement, what) {
  if (!pattern.test(html)) {
    throw new Error(`index.html template is missing the ${what} tag to rewrite.`);
  }
  return html.replace(pattern, replacement);
}

function buildHead(html, route) {
  const url = SITE + route.path;
  html = replaceTag(html, /<title>[\s\S]*?<\/title>/, `<title>${route.title}</title>`, '<title>');
  html = replaceTag(html, /(<meta name="description" content=")[^"]*(")/, `$1${route.description}$2`, 'meta description');
  html = replaceTag(html, /(<meta property="og:title" content=")[^"]*(")/, `$1${route.title}$2`, 'og:title');
  html = replaceTag(html, /(<meta property="og:description" content=")[^"]*(")/, `$1${route.description}$2`, 'og:description');
  html = replaceTag(html, /(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`, 'og:url');
  html = replaceTag(html, /(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`, 'canonical link');
  if (route.noindex) {
    html = html.replace('</head>', '  <meta name="robots" content="noindex" />\n  </head>');
  }
  return html;
}

for (const route of ROUTES) {
  const markup = render(route.path);
  if (!markup || markup.length < route.minChars) {
    throw new Error(
      `Prerender of ${route.path} produced suspiciously little markup (${markup?.length ?? 0} chars, expected >= ${route.minChars}).`
    );
  }

  const html = buildHead(template, route).replace(mount, `<div id="root">${markup}</div>`);

  // Flat <route>.html files (not <route>/index.html): Cloudflare Pages serves
  // /order from order.html directly, with no 308 trailing-slash redirect.
  const outFile =
    route.path === '/'
      ? path.join(root, 'dist', 'index.html')
      : path.join(root, 'dist', `${route.path.slice(1)}.html`);
  mkdirSync(path.dirname(outFile), { recursive: true });
  writeFileSync(outFile, html);
  console.log(
    `Prerendered ${route.path} -> ${path.relative(root, outFile)} (${(markup.length / 1024).toFixed(1)} kB of markup).`
  );
}
