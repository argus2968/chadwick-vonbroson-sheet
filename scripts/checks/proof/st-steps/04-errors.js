const errs = [];
page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 400)));
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 400)));
page.on('requestfailed', (r) => errs.push('failed: ' + r.url()));
page.on('response', (r) => r.status() >= 400 && errs.push(r.status() + ' ' + r.url()));
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
return { errs, app: await page.evaluate(() => !!document.querySelector('.app')) };
