// Turns what the rules engine reports into what happens in the painting. It reads the game and never writes it.
import type { Beat, Director, GameView, ReactionPrompt, ChoicePrompt } from '../game/types';
import { dash } from '../poc/state.svelte';
import { sound } from '../app/audio';
import { typeEl, DIE, type El } from '../poc/elements';
import type { Figures } from './Figures';
import type { Dice, DieSpec } from './Dice';
import { HERO } from '../game/setup';

const kindOf = (sides: number): DieSpec['kind'] => (sides === 4 ? 'd4' : sides === 6 ? 'd6' : sides === 8 ? 'd8' : sides === 10 ? 'd10' : sides === 12 ? 'd12' : 'd20');

export class PaintingDirector implements Director {
  figs: Figures | null = null; dice: Dice | null = null; view: GameView | null = null; el: El = 'steel';
  /** a push of air through the room, for the screen to pass on to the painting */
  gust: (s: number) => void = () => {};
  /** everything but the dice steps back while a roll that matters is in the air */
  hush: (on: boolean) => void = () => {};
  /** time, as the painting keeps it: when the picture is not being drawn, the fight waits */
  clock: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms));
  /** the fight only goes on while you are in the room */
  gate: () => Promise<void> = () => Promise.resolve();

  publish(view: GameView): void { this.view = view; dash.view = view; }
  askReaction(p: ReactionPrompt): Promise<string> { sound.play('reaction.open'); return dash.askReaction(p).then((id) => { sound.play(id === 'pass' ? 'ui.close' : 'reaction.take'); return id; }); }
  askChoice(p: ChoicePrompt): Promise<string> { sound.play('ui.open'); return dash.askChoice(p).then((id) => { sound.play(id === 'keep' ? 'ui.close' : 'reaction.take'); return id; }); }

  private async rollBig(dice: DieSpec[]): Promise<void> {
    const d = this.dice; if (!d) { await this.clock(300); return; }
    this.hush(true); sound.play('dice.throw');
    await d.roll(dice, { size: 1, onBounce: (s) => sound.play('dice.bounce', { gain: s, pan: 0.2 }) });
    d.mark(); sound.play('dice.settle');
  }

  async play(b: Beat): Promise<void> {
    await this.gate();
    const f = this.figs, d = this.dice;
    switch (b.k) {
      case 'encounter_start': { sound.ambience(true); dash.say(b.title, '', 'round', 1500); this.gust(0.9); await this.clock(1300); return; }
      case 'initiative': {
        const mine = b.rolls.find((r) => r.id === HERO);
        if (mine) {
          let used = false;
          await this.rollBig(mine.d20s.map((v) => { const kept = v === mine.kept && !used; if (kept) used = true; return { kind: 'd20' as const, value: v, kept, tone: 'crimson' }; }));
          dash.readout = { id: dash.id(), label: 'Initiative', total: String(mine.total), detail: `${mine.kept}|${mine.bonus >= 0 ? '+' : '−'} ${Math.abs(mine.bonus)}`, outcome: '', bad: false, crit: false };
          await this.clock(1300); dash.readout = null; d?.clear(); this.hush(false);
        }
        return;
      }
      case 'round_start': { sound.play('round'); dash.say(`Round ${b.round}`, '', 'round', 1000); await this.clock(560); return; }
      case 'turn_start': { if (f) f.acting = b.isHero ? null : b.id; if (b.isHero) { sound.play('turn.you'); dash.say('Your turn', '', 'turn', 1100); await this.clock(420); } else { sound.play('turn.other'); await this.clock(340); } return; }
      case 'turn_end': { if (f) f.acting = null; await this.clock(100); return; }
      case 'windup': { if (b.actorId !== HERO) { sound.play('swing', { gain: 0.6 }); await this.clock(260); } return; }
      case 'd20': {
        const word = b.outcome === 'crit' ? 'Critical' : b.outcome === 'nat1' ? 'Natural 1' : b.outcome === 'hit' ? 'Hit' : b.outcome === 'miss' ? 'Miss' : b.outcome === 'pass' ? (b.purpose === 'save' ? 'Saved' : 'Passed') : b.outcome === 'fail' ? 'Failed' : '';
        const bad = b.outcome === 'miss' || b.outcome === 'nat1' || b.outcome === 'fail';
        if (b.hero) {
          let used = false; const tone = DIE[this.el];
          await this.rollBig(b.d20s.map((v) => { const kept = v === b.kept && !used; if (kept) used = true; return { kind: 'd20' as const, value: v, kept, tone }; }));
          const parts = [`${b.d20s.length > 1 ? b.d20s.join(', ') + ' → ' : ''}${b.kept}`, b.bonus ? `${b.bonus > 0 ? '+' : '−'} ${Math.abs(b.bonus)}` : '', b.extra ? `${b.extra > 0 ? '+' : '−'} ${Math.abs(b.extra)}` : ''].filter(Boolean).join(' ');
          void parts;
          dash.readout = { id: dash.id(), label: b.label, total: String(b.total), detail: [String(b.kept), b.bonus ? `${b.bonus > 0 ? '+' : '−'} ${Math.abs(b.bonus)}` : '', b.extra ? `${b.extra > 0 ? '+' : '−'} ${Math.abs(b.extra)}` : ''].filter(Boolean).join('|') + (b.versus != null && (b.knownVersus || b.purpose !== 'attack') ? `|against ${b.versusLabel}` : ''), outcome: word, bad, crit: b.outcome === 'crit' };
          // the die is read, then what you add to it, then what that makes, then what it means
          await this.clock(1150);
          if (b.outcome === 'crit') { sound.play('crit'); d?.flare(true); this.gust(1.4); dash.say('Natural 20', '', 'crit', 1300); await this.clock(900); }
          else if (b.outcome === 'nat1') { sound.play('nat1'); await this.clock(600); }
          else { if (!bad) d?.flare(false); await this.clock(650); }
          dash.readout = null; d?.clear(); this.hush(false);
        } else {
          const side = this.view?.figures[b.who]?.side; let used = false;
          if (d) { void d.roll(b.d20s.map((v) => { const kept = v === b.kept && !used; if (kept) used = true; return { kind: 'd20' as const, value: v, kept, tone: side === 'hostile' ? 'bone' : 'storm' }; }), { size: 0.62, quick: true, onBounce: (s2) => sound.play('dice.bounce', { gain: s2*0.4 }) }).then(() => { d.mark(); return this.clock(700); }).then(() => d.clear()); await this.clock(560); }
          sound.play('dice.settle', { gain: 0.5 });
          dash.pop({ target: b.who, text: String(b.total), sub: word, tone: bad ? '#cfc4b0' : '#fff4dc', kind: 'word' }, 1200);
          await this.clock(600);
        }
        return;
      }
      case 'boost': {
        sound.play('lucky');
        await this.rollBig(b.kind === 'lucky' ? b.rolls.map((v) => ({ kind: 'd20' as const, value: v, kept: true, tone: 'gold' })) : b.rolls.map((v) => ({ kind: 'd4' as const, value: v, kept: true, tone: 'gold' })));
        d?.flare(true);
        dash.readout = { id: dash.id(), label: b.label, total: String(b.total), detail: b.rolls.join('|+ '), outcome: b.outcome === 'hit' ? 'Hit' : b.outcome === 'crit' ? 'Critical' : b.outcome === 'pass' ? 'Passed' : 'Still a miss', bad: b.outcome === 'miss' || b.outcome === 'fail', crit: false };
        await this.clock(1500); dash.readout = null; d?.clear(); this.hush(false);
        return;
      }
      case 'miss': {
        f?.dodge(b.targetId);
        const txt = b.why === 'shield' ? 'Shield' : b.why === 'parry' ? 'Parried' : b.why === 'dodge' ? 'Turned aside' : b.labels.delivery === 'save' ? 'Shrugged off' : 'Miss';
        sound.play(b.why === 'shield' ? 'shield' : b.why === 'parry' ? 'parry' : 'miss');
        dash.pop({ target: b.targetId, text: txt, sub: '', tone: '#fff4dc', kind: 'miss' }, 1300);
        await this.clock(500);
        return;
      }
      case 'damage': {
        const parts = b.parts.filter((p) => p.amount > 0);
        const main = [...parts].sort((x, y) => y.amount - x.amount)[0] ?? b.parts[0];
        const power = Math.min(1.5, 0.35 + b.frac*3)*(b.crit ? 1.4 : 1);
        parts.forEach((p, i) => setTimeout(() => { sound.play(`hit.${p.type}`, { gain: Math.min(1.2, 0.6 + power*0.5) }); f?.strike(b.targetId, p.type, power); if (b.targetId === HERO) dash.hit(HERO); this.gust(0.3 + power*0.5); }, i*150));
        const dice = parts.flatMap((p) => p.dice.flatMap((x) => x.rolls.map((v) => ({ kind: kindOf(x.sides), value: v, kept: true, tone: DIE[typeEl(p.type)] })))).slice(0, 8) as DieSpec[];
        if (dice.length && b.actorId === HERO && d) void d.roll(dice, { size: 0.5, quick: true, onBounce: (s) => sound.play('dice.bounce', { gain: s*0.5 }) }).then(() => this.clock(1100)).then(() => d.clear());
        const sub = parts.length > 1 ? parts.map((p) => `${p.amount} ${p.label === 'Sneak Attack' ? 'sneak attack' : p.type}`).join(', ') : `${main?.type ?? ''}${b.resisted ? ', resisted' : b.halved ? ', halved' : b.immune ? ', immune' : ''}`;
        dash.pop({ target: b.targetId, text: b.immune ? 'Immune' : String(b.total), sub, tone: '#c8102a', kind: b.crit ? 'crit' : 'dmg' }, b.crit ? 2100 : 1800);
        await this.clock(b.crit ? 850 : 560 + parts.length*90);
        return;
      }
      case 'heal': { sound.play('heal'); dash.pop({ target: b.targetId, text: `+${b.amount}`, sub: b.revived ? 'back on their feet' : 'healed', tone: '#e2c184', kind: 'heal' }); await this.clock(420); return; }
      case 'condition': { if (b.on) dash.pop({ target: b.targetId, text: b.label, sub: '', tone: '#8fe0d2', kind: 'word' }, 1400); await this.clock(240); return; }
      case 'reaction_used': { sound.play('reaction.take'); dash.pop({ target: b.who, text: b.name, sub: b.verdict, tone: '#8fe0d2', kind: 'word' }, 1700); await this.clock(380); return; }
      case 'feature': { sound.play('buff'); dash.pop({ target: b.who, text: b.name, sub: b.text, tone: '#e2c184', kind: 'word' }, 1600); await this.clock(320); return; }
      case 'move': { if (b.who === HERO && b.how !== 'engage' && b.how !== 'disengage') { sound.play(b.how === 'fly' ? 'fly' : 'step'); this.gust(0.8); dash.say(/balcony/i.test(b.toZone) ? 'The balcony' : 'The tavern floor', '', 'round', 1500); await this.clock(800); } else await this.clock(140); return; }
      case 'reveal': { sound.play('reveal'); dash.pop({ target: b.id, text: b.stage === 2 ? 'Seen' : 'Something there', sub: '', tone: '#fff4dc', kind: 'word' }, 1600); await this.clock(560); return; }
      case 'learn': { sound.play('learn'); dash.pop({ target: b.id, text: b.fact, sub: 'worked out from the blows', tone: '#e2c184', kind: 'word' }, 1900); await this.clock(320); return; }
      case 'death': { sound.play('tear'); this.gust(1.0); dash.pop({ target: b.id, text: 'Out of the fight', sub: '', tone: '#fff4dc', kind: 'word' }, 1700); await this.clock(1200); return; }
      case 'down': { sound.play('down'); dash.pop({ target: b.id, text: b.id === HERO ? 'You are down' : 'Down', sub: 'death saves begin', tone: '#ff5964', kind: 'crit' }, 1900); await this.clock(700); return; }
      case 'death_save': { sound.play(b.d20 >= 10 ? 'buff' : 'down', { gain: 0.8 }); dash.pop({ target: b.id, text: String(b.d20), sub: `death save, ${b.verdict}`, tone: b.d20 >= 10 ? '#e2c184' : '#ff5964', kind: 'crit' }, 1800); await this.clock(800); return; }
      case 'victory': { sound.play('victory'); this.gust(1.6); dash.say('The Anchor is yours', '', 'victory', 4200); await this.clock(1700); return; }
      case 'defeat': { sound.play('defeat'); dash.say('The room goes dark', '', 'victory', 4200); await this.clock(1700); return; }
      case 'undo': { sound.play('undo'); dash.say('Taken back', '', 'round', 900); await this.clock(300); return; }
      default: return;
    }
  }
}
