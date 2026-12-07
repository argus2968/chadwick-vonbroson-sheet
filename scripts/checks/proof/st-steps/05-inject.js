// inject scripts/checks/proof/st-steps/exp.css (replacing the last injection) and take the rest frame
const fs = await import('node:fs');
const css = fs.readFileSync(lib.root + '/scripts/checks/proof/st-steps/exp.css', 'utf8');
await page.evaluate((css) => { document.getElementById('st-exp')?.remove(); const s = document.createElement('style'); s.id = 'st-exp'; s.textContent = css; document.head.append(s); }, css);
await page.waitForTimeout(300);
return await shot(S.tag ?? 'exp');
