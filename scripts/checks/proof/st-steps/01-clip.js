// a clip of the whole page: S.clip = [x, y, w, h], S.tag = file name
await page.evaluate(() => window.scrollTo(0, 0));
const [x, y, w, h] = S.clip;
return await shot(S.tag, { full: true, clip: { x, y, width: w, height: h } });
