// J: Campaign and rulings. A session note, a ruling flipped, the Rod tracker.
const out = {};
const c = () => lib.sheet(page);
await lib.blurAll(page);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
out.panelClosed = (await page.locator('.insert').count()) === 0;
out.openMs = await lib.timed(page, () => page.keyboard.press('j'), () => !!document.querySelector('.insert'));
await page.waitForTimeout(700);
await lib.shot(page, 'a75-campaign-open');
out.heads = await page.evaluate(() => [...document.querySelectorAll('.insert h2, .insert h3, .insert h4, .insert .lab')].map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 50)).slice(0, 40));
out.fields = await page.evaluate(() => [...document.querySelectorAll('.insert textarea, .insert input')].map((e) => `${e.tagName[0]}:${e.getAttribute('aria-label') ?? e.placeholder ?? ''}=${String(e.value).slice(0, 30)}`).slice(0, 30));
out.scroll = await page.evaluate(() => { const b = document.querySelector('.insert__body'); const s = [...document.querySelectorAll('.insert *')].find((e) => e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible'); return { body: [b?.scrollHeight, b?.clientHeight], scroller: s ? [String(s.className).slice(0, 30), s.scrollHeight, s.clientHeight] : null }; });
return out;
