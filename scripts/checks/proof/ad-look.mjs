// Art director: carry out steps on the built file (from disk, headless) and write stills.
//   node scripts/checks/proof/ad-look.mjs [--w 1280] [--h 1300] [--theme dark] step...
// Steps:  faces:17/20,4/20   card:+1 Rapier   click:<css>   text:<css>|<text> (click el with text)
//         key:Enter   hover:<css>   hovercard:<name>   type:<css>=<text>   wait:400   park
//         shot:<name>[@x,y,w,h]   full:<name>   state   eval:<js>   scroll:<y>   show:<css>
import { launch, open, faces, card, shot, full, stage, park } from './ad-lib.mjs';

const args = process.argv.slice(2);
const opt = { w: 1280, h: 1300, theme: undefined };
const steps = [];
while (args.length) {
  const a = args.shift();
  if (a === '--w') opt.w = Number(args.shift());
  else if (a === '--h') opt.h = Number(args.shift());
  else if (a === '--theme') opt.theme = args.shift();
  else if (a === '--dpr') opt.dpr = Number(args.shift());
  else steps.push(a);
}
const browser = await launch();
const { page } = await open(browser, opt);
for (const s of steps) {
  const at = s.indexOf(':');
  const [op, arg] = at < 0 ? [s, ''] : [s.slice(0, at), s.slice(at + 1)];
  try {
    if (op === 'faces') await faces(page, arg.split(',').map((x) => x.split('/').map(Number)));
    else if (op === 'card') await card(page, arg).click();
    else if (op === 'hovercard') await card(page, arg).hover();
    else if (op === 'click') await page.locator(arg).first().click();
    else if (op === 'text') {
      const [sel, txt] = arg.split('|');
      await page.locator(sel, { hasText: txt }).first().click();
    } else if (op === 'hover') await page.locator(arg).first().hover();
    else if (op === 'key') await page.keyboard.press(arg);
    else if (op === 'type') {
      const eq = arg.lastIndexOf('=');
      await page.locator(arg.slice(0, eq)).first().fill(arg.slice(eq + 1));
    } else if (op === 'wait') await page.waitForTimeout(Number(arg));
    else if (op === 'park') await park(page);
    else if (op === 'state') console.log(JSON.stringify(await stage(page)));
    else if (op === 'scroll') await page.evaluate((y) => window.scrollTo(0, y), Number(arg));
    else if (op === 'show') await page.evaluate((q) => document.querySelector(q)?.scrollIntoView({ block: 'start' }), arg);
    else if (op === 'eval') console.log(JSON.stringify(await page.evaluate(arg)));
    else if (op === 'full') await full(page, arg);
    else if (op === 'shot') {
      const [name, c] = arg.split('@');
      const n = c ? c.split(',').map(Number) : null;
      await shot(page, name, n ? { x: n[0], y: n[1], width: n[2], height: n[3] } : undefined);
    }
  } catch (e) {
    console.log(`STEP FAILED ${s}: ${String(e.message).split('\n')[0]}`);
  }
  if (op === 'card' || op === 'click' || op === 'key' || op === 'text') await page.waitForTimeout(260);
}
if (page.errs.length) console.log('ERRORS\n' + [...new Set(page.errs)].slice(0, 12).join('\n'));
await browser.close();
