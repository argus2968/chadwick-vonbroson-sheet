/**
 * The turn's one line for the DM (the table's End turn): the bodies of what happened this turn,
 * joined, with one status block at the end.
 */
import { describe, expect, it } from 'vitest';
import { receiptBody, rollStatus, turnReceipt } from '../../src/character/engine/receipts';
import { makeDefaultCharacter } from '../../src/character/model/seed';

describe('turnReceipt', () => {
  const c = makeDefaultCharacter();
  const status = rollStatus(c);

  it('receiptBody takes the tag and the status block off a line', () => {
    expect(receiptBody(`[ROLL] +1 Rapier: 24 to hit -> 21 dmg ${status}`)).toBe('+1 Rapier: 24 to hit -> 21 dmg');
    expect(receiptBody('[ACTION] Cunning Action: Hide. [HP 70/70 · AC 21]')).toBe('Cunning Action: Hide.');
    expect(receiptBody('Stealth (DEX): 26 (1d20 [15] +11)')).toBe('Stealth (DEX): 26 (1d20 [15] +11)');
  });

  it('joins the turn into one line with one status block', () => {
    const line = turnReceipt(c, [`[ROLL] +1 Rapier: 24 to hit -> 21 dmg ${status}`, '[ACTION] Cunning Action: Hide.', 'Stealth (DEX): 26 (1d20 [15] +11)']);
    expect(line).toBe(`[TURN] +1 Rapier: 24 to hit -> 21 dmg | Cunning Action: Hide. | Stealth (DEX): 26 (1d20 [15] +11) ${status}`);
    expect(line.match(/\[HP /g)).toHaveLength(1);
  });

  it('says so when nothing was done', () => {
    expect(turnReceipt(c, [])).toBe(`[TURN] No action taken. ${status}`);
    expect(turnReceipt(c, ['', '[ROLL] '])).toBe(`[TURN] No action taken. ${status}`);
  });
});
