import {svelte} from '@sveltejs/vite-plugin-svelte';
import {defineConfig, type Plugin} from 'vite';

/** Builds only: the page preloads every font file (about 100 KB in all), so the first paint already has the tavern's
 *  faces, not a fallback serif that swaps a moment later. The stylesheet alone would find them only once it parsed. */
function preloadFontsInPage(): Plugin {
  return {
    name: 'preload-fonts-in-page',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (_html, {bundle}) =>
        Object.keys(bundle ?? {})
          .filter((fileName) => fileName.endsWith('.woff2'))
          .map((fileName) => ({
            tag: 'link',
            attrs: {rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: '', href: `./${fileName}`},
            injectTo: 'head' as const,
          })),
    },
  };
}

export default defineConfig({
  plugins: [svelte(), preloadFontsInPage()],
  // relative URLs: the app runs at a domain root (euchremaster.com) or under a sub-path (test/update.js)
  base: './',
  // the live preview over Wi-Fi: http://<mac>.local
  server: {allowedHosts: ['.local']},
  build: {target: ['es2022', 'safari16', 'chrome111']},
});
