import { launch, open, box, shot, full } from './lib.mjs';
const b = await launch();
const sizes = (process.argv[2] ?? '1280x1300').split(',').map((s) => s.split('x').map(Number));
for (const [w, h] of sizes) {
  const { ctx, page } = await open(b, { w, h, touch: w <= 820 });
  const sels = ['.mast--main', '.outcome', '.deck', '.strip', '.pad', '.caption', '.rollbar', '.combat', '.atks', '.bonus', '.pools', '.rail', '.mast--side', '.defend', '.mount', '.ref', '.sheet__side', '.sheet__main'];
  const out = {};
  for (const s of sels) out[s] = await box(page, s);
  out.page = await page.evaluate(() => document.documentElement.scrollHeight);
  console.log(w, JSON.stringify(out));
  await shot(page, `rest-${w}.png`);
  await full(page, `rest-${w}-full.png`);
  if (page.errs.length) console.log('ERRS', page.errs.slice(0, 5));
  await ctx.close();
}
await b.close();
