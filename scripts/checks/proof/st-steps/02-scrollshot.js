// scroll the app to S.y and take the viewport (S.tag)
const sc = await page.evaluate((y) => { const cands = [document.querySelector('.app'), document.scrollingElement, document.querySelector('.desk')?.parentElement]; let who = null; for (const c of cands) { if (c && c.scrollHeight > c.clientHeight + 4) { c.scrollTop = y; who = `${c.tagName}.${c.className}`; break; } } return who; }, S.y);
await page.waitForTimeout(250);
const p = await shot(S.tag);
return { sc, p };
