// Rules lens: Pegasus AC with Shield in the Markdown export and the state line.
import { launch, close, open, key, click, settle, text } from './rules-lib.mjs';
await launch();
const { page } = await open();
await click(page, /^Armor class 21\. Press to mark the Shield spell/);
await settle(page, 700);
await key(page, 'c', 1200);
const md = await page.evaluate(() => [...document.querySelectorAll('textarea, pre, code')].map((e) => e.value ?? e.textContent).join('\n'));
console.log('md length', md.length);
console.log(md.split('\n').filter((l) => /pegasus|steed/i.test(l)).slice(0, 12).join('\n'));
await close();
