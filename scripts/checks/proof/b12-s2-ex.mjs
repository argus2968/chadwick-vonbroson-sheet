import { faces } from './b12-lib.mjs';
export async function longExchange(page) {
  await page.keyboard.press('a'); await page.waitForTimeout(200);
  await faces(page, [[20, 20], [4, 20], [9, 20]]); await page.keyboard.press('w'); await page.waitForTimeout(1500);
  await page.keyboard.press('Enter'); await page.waitForTimeout(1200);
  await page.keyboard.press('r'); await page.waitForTimeout(800);
}
