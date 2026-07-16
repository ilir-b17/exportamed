/**
 * SSR entry used only at build time by scripts/prerender.mjs to render every
 * URL-addressable route into its own static dist/<route>/index.html, so
 * crawlers and no-JS clients see real text content. The client bundle
 * hydrates over it (see main.tsx).
 */
import { renderToString } from 'react-dom/server';
import App from './App';

export function render(path: string): string {
  return renderToString(<App ssrPath={path} />);
}
