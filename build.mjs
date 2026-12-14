import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
writeFileSync('index.html', readFileSync('src/index.html', 'utf8').replace('/*BUNDLE*/', () => js));
