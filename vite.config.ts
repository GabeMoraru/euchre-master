import {svelte} from '@sveltejs/vite-plugin-svelte';
import {defineConfig} from 'vite';

export default defineConfig({
  plugins: [svelte()],
  // relative URLs: GitHub Pages serves the app under /euchre-master/
  base: './',
  // the live preview over Wi-Fi: http://<mac>.local
  server: {allowedHosts: ['.local']},
  build: {target: ['es2022', 'safari16', 'chrome111']},
});
