// boxes of the parts of the first screen (page coordinates)
return await page.evaluate(() => {
  const app = document.querySelector('.app');
  const sy = app?.scrollTop ?? 0;
  const one = (e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y + sy)} ${Math.round(r.width)}x${Math.round(r.height)}`; };
  const q = (s) => [...document.querySelectorAll(s)].slice(0, 12).map(one).join(' | ');
  const out = { pageH: app.scrollHeight };
  for (const s of ['.mast--main', '.hp', '.ticket', '.conc', '.outcome', '.deck', '.strip', '.tabs', '.pad', '.caption', '.caption__head', '.caption__text', '.rollbar', '.rollbar__head', '.rollbar__modes', '.rollbar__extra', '.combat', '.atk', '.atk__body', '.atk__l1', '.atk__l2', '.atk__l3', '.atk__dmg', '.dmgbtn', '.rider', '.tohit', '.atkedit', '.bonus', '.tile', '.tile__head', '.tile__fx', '.tile__act', '.pools', '.pool', '.pool__name', '.pool__re', '.rail', '.defend', '.mast--side']) out[s] = q(s);
  return out;
});
