// Put the finished HTML in the page, so it reads without JavaScript and shows up at once
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { render } from '../.ssr/server.js';

const file = new URL('../dist/index.html', import.meta.url);
const html = readFileSync(file, 'utf8');
if (!html.includes('<!--app-->')) throw new Error('index.html has no <!--app--> marker');
writeFileSync(file, html.replace('<!--app-->', render()));
rmSync(new URL('../.ssr', import.meta.url), { recursive: true });
