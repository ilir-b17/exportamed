/**
 * Post-build prerender step: renders the marketing route ("/") with the SSR
 * bundle and injects the markup into dist/index.html so the served HTML body
 * is not empty. Run automatically from `npm run build`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const { render } = await import(
  pathToFileURL(path.join(root, 'dist-ssr', 'entry-server.js')).href
);

const markup = render();
if (!markup || markup.length < 500) {
  throw new Error(`Prerender produced suspiciously little markup (${markup.length} chars).`);
}

const templatePath = path.join(root, 'dist', 'index.html');
const template = readFileSync(templatePath, 'utf8');
const mount = '<div id="root"></div>';
if (!template.includes(mount)) {
  throw new Error('dist/index.html has no empty <div id="root"></div> mount point.');
}

writeFileSync(templatePath, template.replace(mount, `<div id="root">${markup}</div>`));
console.log(`Prerendered "/" into dist/index.html (${(markup.length / 1024).toFixed(1)} kB of markup).`);
