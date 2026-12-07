// Art director's review rig, round 2 (after "The table, round 1"). Headless only: no window is shown.
// Opens the built single file from disk (dist-single/index.html). Changes no source file.
// Stills go to docs/design/shots/m3/table-review/art-director/r2/ so round 1's frames stay for comparison.
import fs from 'node:fs';
import path from 'node:path';
import * as lib from './ad-lib.mjs';

export const { root, launch, open, faces, card, park, box, stage, film, tall } = lib;
export const out = path.join(lib.out, 'r2');
fs.mkdirSync(out, { recursive: true });
export const R = (name) => (path.isAbsolute(name) ? name : path.join(out, name));
export const shot = (page, name, clip) => lib.shot(page, R(name), clip);
export const full = (page, name) => lib.full(page, R(name));
export const sheet = (browser, reel, name, o) => lib.sheet(browser, reel, R(name), o);
export const crops = (browser, files, name, o) => lib.crops(browser, files.map(R), R(name), o);
export const board = (browser, files, name, o) => lib.board(browser, files.map(R), R(name), o);
export const columns = (browser, file, name, o) => lib.columns(browser, R(file), R(name), o);
export const tallShot = (page, name) => lib.tall(page, R(name));

/** Boxes of the table's regions, by selector, for clips that follow the layout instead of fixed pixels. */
export const boxes = (page, sels) =>
  page.evaluate((list) => {
    const o = {};
    for (const s of list) {
      const e = document.querySelector(s);
      if (!e) {
        o[s] = null;
        continue;
      }
      const r = e.getBoundingClientRect();
      o[s] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    }
    return o;
  }, sels);

/** A clip around a box, padded and kept inside the window. */
export const around = (b, pad = 12, vw = 1280, vh = 1300) => {
  const x = Math.max(0, b.x - pad);
  const y = Math.max(0, b.y - pad);
  return { x, y, w: Math.min(vw - x, b.w + pad * 2), h: Math.min(vh - y, b.h + pad * 2) };
};

export const tryDo = async (label, fn) => {
  try {
    await fn();
    return true;
  } catch (e) {
    console.log(`STEP FAILED ${label}: ${String(e.message).split('\n')[0]}`);
    return false;
  }
};
