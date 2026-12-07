import { beforeEach, describe, expect, it } from 'vitest';
import { useTable } from '../../src/ui/table/store';

describe('useTable Milestone 5 encounter roster & round state', () => {
  beforeEach(() => {
    const s = useTable.getState();
    s.resetFoes();
    s.resetRound();
    s.clearStage();
    s.setAsk(null);
  });

  it('tracks combat rounds cleanly and resets on rest', () => {
    expect(useTable.getState().round).toBe(1);
    useTable.getState().nextRound();
    useTable.getState().nextRound();
    expect(useTable.getState().round).toBe(3);
    useTable.getState().resetRound();
    expect(useTable.getState().round).toBe(1);
  });

  it('supports adding, selecting, renaming, damaging, defeating, and removing foes', () => {
    const firstId = useTable.getState().activeFoeId;
    useTable.getState().renameFoe(firstId, 'Cult Fanatic');
    useTable.getState().damageFoe(17);
    expect(useTable.getState().foes[0]).toMatchObject({ name: 'Cult Fanatic', damageDealt: 17, defeated: false });

    useTable.getState().addFoe('Shadow Acolyte');
    const second = useTable.getState().foes[1]!;
    expect(useTable.getState().activeFoeId).toBe(second.id);
    useTable.getState().damageFoe(23);
    expect(useTable.getState().foes[1]!.damageDealt).toBe(23);
    expect(useTable.getState().foes[0]!.damageDealt).toBe(17);

    useTable.getState().toggleFoeDefeated(second.id);
    expect(useTable.getState().foes[1]!.defeated).toBe(true);

    useTable.getState().removeFoe(second.id);
    expect(useTable.getState().foes).toHaveLength(1);
    expect(useTable.getState().activeFoeId).toBe(firstId);
  });

  it('never removes the last remaining foe and resets cleanly', () => {
    const onlyId = useTable.getState().activeFoeId;
    useTable.getState().removeFoe(onlyId);
    expect(useTable.getState().foes).toHaveLength(1);
    useTable.getState().damageFoe(42);
    useTable.getState().resetFoes();
    expect(useTable.getState().foes).toHaveLength(1);
    expect(useTable.getState().foes[0]!.damageDealt).toBe(0);
  });

  it('clears stale target strike burst immediately when Incoming Clash opens', () => {
    useTable.getState().strike('damage', '−17');
    expect(useTable.getState().struck?.text).toBe('−17');
    useTable.getState().setAsk({ kind: 'incoming' });
    expect(useTable.getState().struck).toBeNull();
  });
});
