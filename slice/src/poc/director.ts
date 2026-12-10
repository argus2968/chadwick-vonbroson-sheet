// Turns what the rules engine reports into what the dashboard does. It reads the game and never writes it.
import type { Beat, Director, GameView, ReactionPrompt, ChoicePrompt } from '../game/types';
import type { DieSpec } from '../stage/Dice';
import { dash } from './state.svelte';
import { sound } from '../app/audio';
import { typeEl, TONE, DIE, type El } from './elements';
import type { DiceLayer } from './DiceLayer';
import { HERO } from '../game/setup';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const kindOf = (sides: number): DieSpec['kind'] => (sides === 4 ? 'd4' : sides === 6 ? 'd6' : sides === 8 ? 'd8' : sides === 10 ? 'd10' : sides === 12 ? 'd12' : 'd20');

export class DashDirector implements Director {
  layer: DiceLayer | null = null;
  view: GameView | null = null;
  /** the element of the card in play, so the dice match it */
  el: El = 'steel';

  private centre(sel: string): { x: number; y: number } | null { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  private tray(): { x: number; y: number } { return this.centre('[data-tray]') ?? { x: window.innerWidth * 0.78, y: window.innerHeight * 0.72 }; }
  private name(id: string): string { const f = this.view?.figures[id]; return id === HERO ? 'You' : f?.short ?? ''; }

  publish(view: GameView): void { this.view = view; dash.view = view; }

  askReaction(p: ReactionPrompt): Promise<string> {
    sound.play('reaction.open');
    return dash.askReaction(p).then((id) => { sound.play(id === 'pass' ? 'ui.close' : 'reaction.take'); return id; });
  }
  askChoice(p: ChoicePrompt): Promise<string> {
    sound.play('ui.open');
    return dash.askChoice(p).then((id) => { sound.play(id === 'keep' ? 'ui.close' : 'reaction.take'); return id; });
  }

  private async rollBig(dice: DieSpec[], ms = 820): Promise<void> {
    const d = this.layer?.dice; if (!d) { await wait(300); return; }
    const to = this.tray();
    sound.play('dice.throw');
    await d.roll({ dice, from: { x: to.x + 240, y: to.y + 170 }, to, size: 46, ms, onBounce: (_i, s) => sound.play('dice.bounce', { gain: s, pan: 0.5 }) });
    d.mark(); sound.play('dice.settle');
  }

  async play(b: Beat): Promise<void> {
    switch (b.k) {
      case 'encounter_start': { sound.ambience(true); sound.play('paint'); dash.say(b.place, 'Red dusk on the docks', 'place', 2300); await wait(1500); return; }
      case 'initiative': {
        const mine = b.rolls.find((r) => r.id === HERO);
        if (mine) {
          let used = false;
          await this.rollBig(mine.d20s.map((v) => { const kept = v === mine.kept && !used; if (kept) used = true; return { kind: 'd20' as const, value: v, kept, tone: 'crimson' as const }; }));
          dash.readout = { id: dash.id(), label: 'Initiative', total: String(mine.total), detail: `${mine.kept} ${mine.bonus >= 0 ? '+' : '−'} ${Math.abs(mine.bonus)}`, outcome: '', bad: false, crit: false };
          await wait(950);
          dash.readout = null; this.layer?.dice.clear(260);
        }
        return;
      }
      case 'round_start': { sound.play('round'); dash.say(`Round ${b.round}`, '', 'round', 1000); await wait(520); return; }
      case 'turn_start': {
        if (b.isHero) { dash.acting = null; sound.play('turn.you'); dash.say('Your turn', '', 'turn', 1100); await wait(380); }
        else { dash.acting = b.id; sound.play('turn.other'); await wait(240); }
        return;
      }
      case 'turn_end': { await wait(90); return; }
      case 'windup': { dash.acting = b.actorId === HERO ? null : b.actorId; if (b.actorId !== HERO) { sound.play('swing', { gain: 0.6 }); await wait(200); } return; }
      case 'd20': {
        const word = b.outcome === 'crit' ? 'Critical' : b.outcome === 'nat1' ? 'Natural 1' : b.outcome === 'hit' ? 'Hit' : b.outcome === 'miss' ? 'Miss' : b.outcome === 'pass' ? (b.purpose === 'save' ? 'Saved' : 'Passed') : b.outcome === 'fail' ? 'Failed' : '';
        const bad = b.outcome === 'miss' || b.outcome === 'nat1' || b.outcome === 'fail';
        if (b.hero) {
          let used = false;
          const tone = DIE[this.el];
          await this.rollBig(b.d20s.map((v) => { const kept = v === b.kept && !used; if (kept) used = true; return { kind: 'd20' as const, value: v, kept, tone }; }));
          const parts = [`${b.d20s.length > 1 ? b.d20s.join(' / ') + ' → ' : ''}${b.kept}`, b.bonus ? `${b.bonus > 0 ? '+' : '−'} ${Math.abs(b.bonus)}` : '', b.extra ? `${b.extra > 0 ? '+' : '−'} ${Math.abs(b.extra)}` : ''].filter(Boolean).join(' ');
          dash.readout = { id: dash.id(), label: b.label, total: String(b.total), detail: parts + (b.versus != null && (b.knownVersus || b.purpose !== 'attack') ? ` · against ${b.versusLabel}` : ''), outcome: word, bad, crit: b.outcome === 'crit' };
          if (b.outcome === 'crit') { sound.play('crit'); this.layer?.dice.flare(true); dash.say('Natural 20', '', 'crit', 1300); dash.shake = dash.id(); await wait(900); }
          else if (b.outcome === 'nat1') { sound.play('nat1'); await wait(560); }
          else { if (!bad) this.layer?.dice.flare(false); await wait(420); }
          dash.readout = null; this.layer?.dice.clear(240);
        } else {
          sound.play('dice.settle', { gain: 0.5 });
          dash.chip = { ...dash.chip, [b.who]: { text: `${b.total}${word ? ' · ' + word : ''}`, n: dash.id(), bad } };
          await wait(520);
        }
        return;
      }
      case 'boost': {
        sound.play('lucky');
        await this.rollBig(b.kind === 'lucky' ? b.rolls.map((v) => ({ kind: 'd20' as const, value: v, kept: true, tone: 'gold' as const })) : b.rolls.map((v) => ({ kind: 'd4' as const, value: v, kept: true, tone: 'gold' as const })), 700);
        this.layer?.dice.flare(true);
        dash.readout = { id: dash.id(), label: b.label, total: String(b.total), detail: b.rolls.join(' + '), outcome: b.outcome === 'hit' ? 'Hit' : b.outcome === 'crit' ? 'Critical' : b.outcome === 'pass' ? 'Passed' : 'Still a miss', bad: b.outcome === 'miss' || b.outcome === 'fail', crit: false };
        await wait(800); dash.readout = null; this.layer?.dice.clear(240);
        return;
      }
      case 'miss': {
        dash.dodge(b.targetId);
        const txt = b.why === 'shield' ? 'Shield' : b.why === 'parry' ? 'Parried' : b.why === 'dodge' ? 'Turned aside' : b.labels.delivery === 'save' ? 'Shrugged off' : 'Miss';
        sound.play(b.why === 'shield' ? 'shield' : b.why === 'parry' ? 'parry' : 'miss');
        dash.pop({ target: b.targetId, text: txt, sub: '', tone: '#efe6d2', kind: 'miss' }, 1300);
        await wait(460);
        return;
      }
      case 'damage': {
        const parts = b.parts.filter((p) => p.amount > 0);
        const main = [...parts].sort((x, y) => y.amount - x.amount)[0] ?? b.parts[0];
        const power = Math.min(1.5, 0.35 + b.frac * 3) * (b.crit ? 1.4 : 1);
        parts.forEach((p, i) => setTimeout(() => {
          const el = typeEl(p.type);
          sound.play(`hit.${p.type}`, { gain: Math.min(1.2, 0.6 + power * 0.5) });
          dash.mark({ target: b.targetId, el, x: 0.58 + Math.random() * 0.34, y: 0.3 + Math.random() * 0.5, rot: Math.random() * 360, seq: b.seq, size: 0.6 + power * 0.5 });   // on the right of the slip, clear of the words
          dash.hit(b.targetId);
        }, i * 130));
        if (b.targetId === HERO || power > 0.9) dash.shake = dash.id();
        // the dice that made the number, when it was your blow
        const dice = parts.flatMap((p) => p.dice.flatMap((d) => d.rolls.map((v) => ({ kind: kindOf(d.sides), value: v, kept: true, tone: DIE[typeEl(p.type)] })))).slice(0, 8) as DieSpec[];
        if (dice.length && b.actorId === HERO && this.layer) {
          const to = this.tray();
          void this.layer.dice.roll({ dice, from: { x: to.x + 200, y: to.y + 150 }, to: { x: to.x, y: to.y + 6 }, size: 22, ms: 480, spread: 46, onBounce: (_i, s) => sound.play('dice.bounce', { gain: s * 0.5 }) }).then(() => wait(900)).then(() => this.layer?.dice.clear(260));
        }
        const sub = parts.length > 1 ? parts.map((p) => `${p.amount} ${p.label === 'Sneak Attack' ? 'Sneak Attack' : p.type}`).join(' · ') : `${main?.type ?? ''}${b.resisted ? ' · resisted' : b.halved ? ' · halved' : b.immune ? ' · immune' : ''}`;
        dash.pop({ target: b.targetId, text: b.immune ? 'Immune' : String(b.total), sub, tone: TONE[typeEl(main?.type ?? 'slashing')], kind: b.crit ? 'crit' : 'dmg' }, b.crit ? 2000 : 1650);
        await wait(b.crit ? 760 : 480 + parts.length * 80);
        return;
      }
      case 'heal': { sound.play('heal'); dash.pop({ target: b.targetId, text: `+${b.amount}`, sub: b.revived ? 'Back on their feet' : 'healed', tone: '#e2c184', kind: 'heal' }); await wait(420); return; }
      case 'condition': { if (b.on) dash.pop({ target: b.targetId, text: b.label, sub: '', tone: '#8fe0d2', kind: 'word' }, 1400); await wait(240); return; }
      case 'reaction_used': { sound.play('reaction.take'); dash.pop({ target: b.who, text: b.name, sub: b.verdict, tone: '#8fe0d2', kind: 'word' }, 1700); await wait(380); return; }
      case 'feature': { sound.play('buff'); dash.pop({ target: b.who, text: b.name, sub: b.text, tone: '#e2c184', kind: 'word' }, 1600); await wait(320); return; }
      case 'move': { if (b.who === HERO && b.how !== 'engage' && b.how !== 'disengage') { sound.play(b.how === 'fly' ? 'fly' : 'step'); dash.say(/balcony/i.test(b.toZone) ? 'The balcony' : 'The tavern floor', /balcony/i.test(b.toZone) ? '15 ft up · half cover behind the rail' : 'Tables, stools, the long bar', 'place', 1700); await wait(900); } else await wait(140); return; }
      case 'reveal': { sound.play('reveal'); dash.pop({ target: b.id, text: b.stage === 2 ? 'Seen' : 'Something there', sub: '', tone: '#efe6d2', kind: 'word' }, 1600); await wait(420); return; }
      case 'learn': { sound.play('learn'); dash.pop({ target: b.id, text: b.fact, sub: 'Worked out from the blows', tone: '#e2c184', kind: 'word' }, 1900); await wait(320); return; }
      case 'death': { sound.play('tear'); dash.pop({ target: b.id, text: 'Out of the fight', sub: '', tone: '#efe6d2', kind: 'word' }, 1700); await wait(820); return; }
      case 'down': { sound.play('down'); dash.pop({ target: b.id, text: b.id === HERO ? 'You are down' : 'Down', sub: 'Death saves begin', tone: '#e2535b', kind: 'crit' }, 1900); await wait(700); return; }
      case 'death_save': { sound.play(b.d20 >= 10 ? 'buff' : 'down', { gain: 0.8 }); dash.pop({ target: b.id, text: String(b.d20), sub: `Death save · ${b.verdict}`, tone: b.d20 >= 10 ? '#e2c184' : '#e2535b', kind: 'crit' }, 1800); await wait(800); return; }
      case 'victory': { sound.play('victory'); dash.acting = null; dash.say('The Anchor is yours', 'The fight is over', 'victory', 4200); await wait(1600); return; }
      case 'defeat': { sound.play('defeat'); dash.say('The room goes dark', '', 'victory', 4200); await wait(1600); return; }
      case 'undo': { sound.play('undo'); dash.marks = dash.marks.filter((m) => m.seq <= b.toSeq); dash.say('Taken back', '', 'round', 900); await wait(300); return; }
      default: return;
    }
  }
}
