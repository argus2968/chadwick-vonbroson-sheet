// Hidden on: the first screen at night
await page.locator('.sw', { hasText: /^\s*Hidden/i }).first().click();
await page.mouse.move(4, 4);
await page.waitForTimeout(700);
return await shot(S.tag ?? 'hidden');
