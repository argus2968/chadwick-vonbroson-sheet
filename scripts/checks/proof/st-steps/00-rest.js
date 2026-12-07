// the rest frame and the boxes of the first screen
const p = await shot(S.tag ?? 'rest-1280');
const b = await page.evaluate(() => {
  const q = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y + window.scrollY), Math.round(r.width), Math.round(r.height)]; };
  const app = document.querySelector('.app');
  return { pageH: app ? app.scrollHeight : document.documentElement.scrollHeight, mast: q('.mast'), outcome: q('.outcome'), strip: q('.strip'), rollbar: q('.rollbar'), combat: q('.combat'), atks: q('.atks'), bonus: q('.bonus'), pools: q('.pools'), rail: q('.rail'), side: q('.sheet__side'), rows: [...document.querySelectorAll('.atk')].map((e) => { const r = e.getBoundingClientRect(); return `${e.dataset.row}@${Math.round(r.y)}+${Math.round(r.height)}`; }) };
});
return { p, b };
