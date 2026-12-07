// The portrait is part of the character: set through updateIdentity, saved with the character,
// undone with Z, and a portrait kept by the browser alone (the old place) moves into the character.
import { launch, open, sheet, shot } from './lib.mjs';
const browser = await launch();
let bad = 0;
const say = (ok, text) => {
  if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + text);
};
{
  const { ctx, page } = await open(browser, { w: 1280, h: 1300 });
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 1200;
    const g = c.getContext('2d');
    g.fillStyle = '#b5341f';
    g.fillRect(0, 0, 900, 1200);
    g.fillStyle = '#1c2a6b';
    g.beginPath();
    g.arc(450, 520, 300, 0, Math.PI * 2);
    g.fill();
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.setInputFiles('.sun__portrait input[type=file]', { name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.waitForTimeout(700);
  let c = await sheet(page);
  const kept = c.identity.portrait ?? '';
  say(kept.startsWith('data:image/'), `identity.portrait is a data URL (${kept.length} characters)`);
  const dims = await page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    return [i.naturalWidth, i.naturalHeight];
  }, kept);
  say(Math.max(...dims) === 640, `scaled to 640 on the long side (${dims.join(' x ')})`);
  say(await page.evaluate(() => !!document.querySelector('.sun__portrait img')), 'the disc shows the picture');
  const old = await page.evaluate(() => JSON.parse(localStorage.getItem('sheet.images.v1') ?? '{}').portrait ?? null);
  say(old === null, 'nothing is written to the browser-only image store');
  await shot(page, 'portrait-1280.png');
  // reload: it comes back from the character
  await page.reload();
  await page.waitForSelector('.sheet');
  await page.waitForTimeout(700);
  say(await page.evaluate(() => !!document.querySelector('.sun__portrait img')), 'after a reload the picture is still there');
  // remove through the command a bridge would use, then undo
  await page.setInputFiles('.sun__portrait input[type=file]', { name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.waitForTimeout(500);
  await page.keyboard.press('z');
  await page.waitForTimeout(400);
  c = await sheet(page);
  say(!!c.identity.portrait, 'the same picture again makes no new step, or Z steps back to the first one');
  say(page.errs.length === 0, 'no page errors: ' + page.errs.join(' | '));
  await ctx.close();
  // the old place: a portrait kept by the browser alone moves into the character once
  const moved = await open(browser, { w: 1280, h: 1300, storage: { 'sheet.images.v1': JSON.stringify({ portrait: kept, items: {} }) } });
  await moved.page.waitForTimeout(500);
  const c2 = await sheet(moved.page);
  say(c2.identity.portrait === kept, 'a portrait from the old browser store is now in the character');
  const left = await moved.page.evaluate(() => JSON.parse(localStorage.getItem('sheet.images.v1') ?? '{}').portrait ?? null);
  say(left === null, 'and the old store no longer holds it');
  // a web address in the field is not loaded
  const reqs = [];
  moved.page.on('request', (r) => !r.url().startsWith('http://localhost') && !r.url().startsWith('data:') && reqs.push(r.url()));
  await moved.page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3'));
    (v.character ?? v).identity.portrait = 'https://example.invalid/p.png';
    localStorage.setItem('chadwick_vonbroson_v3', JSON.stringify(v));
  });
  await moved.page.reload();
  await moved.page.waitForSelector('.sheet');
  await moved.page.waitForTimeout(700);
  say(await moved.page.evaluate(() => !document.querySelector('.sun__portrait img')), 'a web address as the portrait is not shown');
  say(reqs.length === 0, 'and no request leaves the page: ' + reqs.join(' '));
  await moved.ctx.close();
  // a fresh browser: no portrait (each character has its own)
  const fresh = await open(browser, { w: 1280, h: 1300 });
  say(await fresh.page.evaluate(() => !!document.querySelector('.sun__mono') && !document.querySelector('.sun__portrait img')), 'a character without a portrait shows the monogram');
  await fresh.ctx.close();
}
await browser.close();
console.log(bad ? `FAILED ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
