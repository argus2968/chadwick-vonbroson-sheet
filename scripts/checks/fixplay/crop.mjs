// Crop a saved frame: node crop.mjs in.png out.png x y w h
import { chromium } from 'playwright';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { shots } from './lib.mjs';
const [inp, out, x, y, w, h] = process.argv.slice(2);
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: Number(w), height: Number(h) } });
await p.setContent(`<body style="margin:0;overflow:hidden"><img src="${pathToFileURL(path.join(shots, inp)).href}" style="position:absolute;left:${-x}px;top:${-y}px"></body>`);
await p.waitForTimeout(150);
await p.screenshot({ path: path.join(shots, out) });
await b.close();
