// Which Sneak Attack term opens first at 1280x700, and does its card hold nested terms?
import { launch, open } from './lib.mjs';
const b = await launch();
const { ctx, page } = await open(b, { w: 1280, h: Number(process.env.H ?? 700) });
const all = await page.locator('.sheet .term', { hasText: /^Sneak Attack$/ }).evaluateAll((l) => l.map((e) => e.className + ' @' + Math.round(e.getBoundingClientRect().y) + ' in ' + e.parentElement.className));
console.log(all.join('\n'));
const first = page.locator('.sheet .term', { hasText: /^Sneak Attack$/ }).first();
await first.scrollIntoViewIfNeeded();
await first.hover();
await page.waitForTimeout(900);
console.log(await page.evaluate(() => [...document.querySelectorAll('.tip')].map((t) => t.dataset.depth + ' ' + t.querySelector('.tip__title')?.textContent + ' terms:' + t.querySelectorAll('.term').length + ' :: ' + t.innerText.slice(0, 300).replace(/\s+/g, ' '))));
const inner = page.locator(".tip[data-depth=\"0\"] .term").first();
console.log("inner", await inner.textContent(), JSON.stringify(await inner.boundingBox()), JSON.stringify(await page.locator(".tip").first().boundingBox()), await page.evaluate(() => scrollY));
await page.evaluate(() => { window.__log = []; new MutationObserver((m) => m.forEach((r) => { r.addedNodes.forEach((n) => window.__log.push("+" + (n.textContent||"").slice(0,40) + " t=" + Math.round(performance.now()))); r.removedNodes.forEach((n) => window.__log.push("-" + (n.textContent||"").slice(0,40) + " t=" + Math.round(performance.now()))); })).observe(document.querySelector(".tip-layer"), { childList: true, subtree: false }); });
console.log("hit", await page.evaluate(() => { const t = document.querySelector(".tip .term"); const r = t.getBoundingClientRect(); const e = document.elementFromPoint(r.x + 10, r.y + 7); return [t.outerHTML.slice(0, 200), e?.outerHTML.slice(0, 160)]; }));
const bb = await inner.boundingBox(); await page.mouse.move(bb.x + 10, bb.y + 7, { steps: 8 }); await page.waitForTimeout(900);
console.log(await page.evaluate(() => [...document.querySelectorAll(".tip")].map((t) => t.dataset.depth + " " + t.querySelector(".tip__title")?.textContent + " " + JSON.stringify(t.getBoundingClientRect()))));
console.log("errs", page.errs, await page.evaluate(() => window.__log)); await page.waitForTimeout(1500); console.log(await page.locator(".tip").count());
await ctx.close(); await b.close();
