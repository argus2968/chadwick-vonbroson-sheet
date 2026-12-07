// Looks at the table: opens the app headless, carries out a list of steps, writes one frame.
//   node scripts/checks/table/look.mjs <out.png> [--w 1280] [--h 1300] [--theme dark] [--full] [--clip x,y,w,h] step...
// Steps:  faces:17/20,4/20   card:+1 Rapier   click:<css>   key:Enter   hover:<css>   hovercard:<name>
//         type:<css>=<text>  wait:400         state:        (prints the stage's state)
import { launch, open, faces, card, shot, full, stage } from './lib.mjs';

const args = process.argv.slice(2);
const out = args.shift();
const opt = { w: 1280, h: 1300, theme: undefined, full: false, clip: null };
const steps = [];
while (args.length) {
  const a = args.shift();
  if (a === '--w') opt.w = Number(args.shift());
  else if (a === '--h') opt.h = Number(args.shift());
  else if (a === '--theme') opt.theme = args.shift();
  else if (a === '--full') opt.full = true;
  else if (a === '--clip') opt.clip = args.shift().split(',').map(Number);
  else steps.push(a);
}
const browser = await launch();
const { page } = await open(browser, { w: opt.w, h: opt.h, theme: opt.theme });
for (const s of steps) {
  const at = s.indexOf(':');
  const [op, arg] = at < 0 ? [s, ''] : [s.slice(0, at), s.slice(at + 1)];
  if (op === 'faces') await faces(page, arg.split(',').map((x) => x.split('/').map(Number)));
  else if (op === 'card') await card(page, arg).click();
  else if (op === 'hovercard') await card(page, arg).hover();
  else if (op === 'click') await page.locator(arg).first().click();
  else if (op === 'hover') await page.locator(arg).first().hover();
  else if (op === 'key') await page.keyboard.press(arg);
  else if (op === 'type') {
    const eq = arg.lastIndexOf('=');
    await page.locator(arg.slice(0, eq)).first().fill(arg.slice(eq + 1));
  } else if (op === 'wait') await page.waitForTimeout(Number(arg));
  else if (op === 'state') console.log(JSON.stringify(await stage(page)));
  else if (op === 'scroll') await page.evaluate((y) => window.scrollTo(0, y), Number(arg));
  else if (op === 'mouse') await page.mouse.move(...arg.split(',').map(Number));
  else if (op === 'show') await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'start' }), arg);
  else if (op === 'eval') console.log(JSON.stringify(await page.evaluate(arg)));
  if (op === 'card' || op === 'click' || op === 'key') await page.waitForTimeout(260);
}
await page.waitForTimeout(350);
if (opt.full) await full(page, out);
else await shot(page, out, opt.clip ? { x: opt.clip[0], y: opt.clip[1], width: opt.clip[2], height: opt.clip[3] } : undefined);
if (page.errs.length) console.log('ERRORS\n' + [...new Set(page.errs)].slice(0, 12).join('\n'));
await browser.close();
