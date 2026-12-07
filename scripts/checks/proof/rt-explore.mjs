// Explore: what the table shows at rest (cards, facts, tokens), and the storage shape.
const { launch, fresh, txt, whole, raw } = await import('./rt-lib.mjs');
const browser = await launch();
const page = await fresh(browser);
await whole(page, '00-rest.png');
const cards = await page.evaluate(() =>
  [...document.querySelectorAll('.tcard')].map((c) => ({
    id: c.getAttribute('data-card'),
    name: c.querySelector('.tcard__name')?.textContent?.trim(),
    alive: c.getAttribute('data-playable') ?? c.getAttribute('aria-disabled'),
    text: c.textContent.replace(/\s+/g, ' ').trim().slice(0, 140),
  })),
);
console.log('CARDS', JSON.stringify(cards, null, 0));
console.log('FACTS', await page.evaluate(() => [...document.querySelectorAll('.fact')].map((f) => `${f.dataset.stateId ?? '?'}:${f.textContent.trim()}`).join(' ; ')));
console.log('TOKENS', await txt(page, '.ttoken'));
console.log('AC', await txt(page, '.ac'));
console.log('OFFERS/COINS', await txt(page, '.coin, .tok, [data-pool]'));
const r = JSON.parse(await raw(page));
console.log('STORE KEYS', Object.keys(r), Object.keys(r.character ?? {}).join(','));
console.log('LS KEYS', await page.evaluate(() => Object.keys(localStorage).join(',')));
console.log('ERRS', page.errs);
await browser.close();
