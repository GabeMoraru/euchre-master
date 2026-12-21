import {svelte} from '@sveltejs/vite-plugin-svelte';
import {defineConfig} from 'vite';

export default defineConfig({
  plugins: [svelte()],
  // relative URLs: the app runs at a domain root (euchremaster.com) or under a sub-path (test/update.js)
  base: './',
  // the live preview over Wi-Fi: http://<mac>.local
  server: {allowedHosts: ['.local']},
  build: {target: ['es2022', 'safari16', 'chrome111']},
});
