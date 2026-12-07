import { beforeEach, describe, expect, it } from 'vitest';
import { addEncounterFoe, removeEncounterFoe, switchEncounterFoe, useTable } from '../../src/ui/table/store';
import { compactBeat } from '../../src/ui/arena/TurnChronicle';
import { createPlayAdapter } from '../../src/ui/view/adapter';
import { createSheetStore, memoryStorage } from '../../src/store';

describe('useTable Milestone 5 encounter roster, per-foe isolation & TurnChronicle', () => {
  beforeEach(() => {
    const s = useTable.getState();
    s.resetFoes();
    s.resetRound();
    s.clearStage();
    s.setAsk(null);
    s.setTurnFlavor('');
  });

  it('tracks combat rounds cleanly and resets on rest', () => {
    expect(useTable.getState().round).toBe(1);
    useTable.getState().nextRound();
    useTable.getState().nextRound();
    expect(useTable.getState().round).toBe(3);
    useTable.getState().resetRound();
    expect(useTable.getState().round).toBe(1);
  });

  it('isolates per-foe AC, target states, damageDealt, and armed riders across switches', () => {
    const store = createSheetStore({ storage: memoryStorage() });
    const adapter = createPlayAdapter({ store, uiStorage: null, clipboard: null });

    const foe1Id = useTable.getState().activeFoeId;
    useTable.getState().renameFoe(foe1Id, 'Cult Fanatic');
    adapter.actions.setTargetAc(18);
    adapter.actions.toggleState('targetStates', 'ally-5ft');
    useTable.getState().damageFoe(17);
    useTable.getState().setRider({ attackId: 'atk-bb', riderId: 'bb-move', label: 'If target moves', dice: '2d8' });

    // Add Foe 2 -> Foe 1 is snapshotted, Foe 2 starts completely clean
    const foe2 = addEncounterFoe('Shadow Acolyte', adapter.actions, adapter.getController().live);
    expect(useTable.getState().activeFoeId).toBe(foe2.id);
    expect(adapter.getController().live.target.ac).toBeNull();
    expect(adapter.getController().live.targetStates).toEqual([]);
    expect(useTable.getState().rider).toBeNull();

    // Give Foe 2 its own AC 13 & damage 23
    adapter.actions.setTargetAc(13);
    useTable.getState().damageFoe(23);

    // Switch back to Foe 1 -> AC 18, ally-5ft, and Booming Blade rider are all faithfully restored!
    switchEncounterFoe(foe1Id, adapter.actions, adapter.getController().live);
    expect(adapter.getController().live.target.ac).toBe(18);
    expect(adapter.getController().live.targetStates).toEqual(['ally-5ft']);
    expect(useTable.getState().rider?.dice).toBe('2d8');
    expect(useTable.getState().foes.find((f) => f.id === foe1Id)?.damageDealt).toBe(17);

    // Switch back to Foe 2 -> AC 13, no states, no rider, 23 dmg!
    switchEncounterFoe(foe2.id, adapter.actions, adapter.getController().live);
    expect(adapter.getController().live.target.ac).toBe(13);
    expect(adapter.getController().live.targetStates).toEqual([]);
    expect(useTable.getState().rider).toBeNull();

    // Removing active Foe 2 cleanly falls back to Foe 1's state
    removeEncounterFoe(foe2.id, adapter.actions);
    expect(useTable.getState().activeFoeId).toBe(foe1Id);
    expect(adapter.getController().live.target.ac).toBe(18);
    expect(adapter.getController().live.targetStates).toEqual(['ally-5ft']);
    adapter.destroy();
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

  it('distills verbose receipts into clean footer pills and carries turnFlavor into endTurn', async () => {
    expect(compactBeat('[ROLL] Wisdom Save (WIS): 16 (1d20[11]+5) [HP 70/70]')).toBe('Wisdom Save · 16');
    expect(compactBeat('[ROLL] Booming Blade (+1 Rapier): 19 (1d20[10]+9) -> 24 dmg (1d8+6+1d8+3d6) [HP 70/70]')).toBe(
      'Booming Blade · 19 → 24 dmg',
    );
    const store = createSheetStore({ storage: memoryStorage() });
    let copied = '';
    const adapter = createPlayAdapter({
      store,
      uiStorage: null,
      clipboard: {
        async writeText(t) {
          copied = t;
        },
      },
    });
    adapter.actions.note('Cunning Action: Hide');
    const ok = await adapter.actions.endTurn('Vaults behind the pillar.');
    expect(ok).toBe(true);
    expect(copied.startsWith('Vaults behind the pillar.\n[TURN]')).toBe(true);
    adapter.destroy();
  });
});
