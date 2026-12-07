// A frame of the whole page at a width: the viewport is made as tall as the page.
import { launch, open, shot } from './lib.mjs';
const b = await launch();
const [w, name = `tall-${process.argv[2] ?? 1280}.png`, theme] = [Number(process.argv[2] ?? 1280), process.argv[3], process.argv[4]];
const { ctx, page } = await open(b, { w, h: Number(process.argv[5] ?? 2400), theme, touch: w <= 820 });
await shot(page, name);
console.log(page.errs.slice(0, 5));
await ctx.close();
await b.close();
