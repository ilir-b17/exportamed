/**
 * SSR entry used only at build time by scripts/prerender.mjs to render the
 * public marketing page ("/") into dist/index.html, so crawlers and no-JS
 * clients see real text content. The client bundle hydrates over it
 * (see main.tsx). Dynamic routes like /order stay client-rendered.
 */
import { renderToString } from 'react-dom/server';
import App from './App';

export function render(): string {
  return renderToString(<App />);
}
