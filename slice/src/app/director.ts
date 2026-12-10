// The director: turns what the rules layer reports into motion, light and sound.
// It never decides an outcome. The matchmaker below pairs the labels on each
// event with a response, stepping back to a more general one until something fits.
import type { Beat, ChoicePrompt, DamagePart, DamageType, Director, GameView, Labels, ReactionPrompt } from '../game/types';
import { BALCONY, HERO } from '../game/setup';
import type { Stage, FigState } from '../stage/Stage';
import type { DieSpec } from '../stage/Dice';
import { sound } from './audio';
import { ui } from './store.svelte';

type V2 = { x: number; y: number };

// ---------------------------------------------------------------- the matchmaker
interface Response { key: string; mark: number; a: string; b: string; sound: string; fig?: 'ghost' | 'double' | 'frost' | 'drain'; add?: boolean; size: number; ms: number; trace: string; word: string; tone: string; die: DieSpec['tone'] }
const R = (key: string, mark: number, a: string, b: string, snd: string, trace: string, tone: string, die: DieSpec['tone'], extra: Partial<Response> = {}): Response => ({ key, mark, a, b, sound: snd, trace, word: trace, tone, die, size: 300, ms: 520, ...extra });
const LIBRARY: Response[] = [
  // most exact first: a named spell or action
  R('spell:green-flame-blade', 2, '#eaffb0', '#35c04a', 'hit.fire', 'fire', '#9ff07a', 'teal', { add: true, size: 360, ms: 700 }),
  R('tag:green-flame-splash', 2, '#eaffb0', '#35c04a', 'hit.fire', 'fire', '#9ff07a', 'teal', { add: true, size: 300, ms: 700 }),
  R('tag:booming-blade-move', 4, '#ffffff', '#8fb8ff', 'hit.thunder', 'thunder', '#bcd6ff', 'storm', { fig: 'double', size: 560, ms: 800 }),
  R('tag:flask', 2, '#ffe08a', '#e2471c', 'hit.fire', 'fire', '#ffb060', 'ember', { add: true, size: 460, ms: 820 }),
  // then the kind of damage
  R('type:slashing', 0, '#fff6e6', '#ff9d8a', 'hit.slashing', 'slashing', '#f3e6d0', 'crimson', { size: 380, ms: 380 }),
  R('type:piercing', 6, '#fff6e6', '#ffc9b0', 'hit.piercing', 'piercing', '#f3e6d0', 'crimson', { size: 300, ms: 460 }),
  R('type:bludgeoning', 9, '#fff6e6', '#e2c9a0', 'hit.bludgeoning', 'bludgeoning', '#e8d9bf', 'bone', { size: 400, ms: 560 }),
  R('type:fire', 2, '#ffe08a', '#e2471c', 'hit.fire', 'fire', '#ffb060', 'ember', { add: true, size: 340, ms: 720 }),
  R('type:cold', 16, '#f4fbff', '#8fd0ff', 'hit.cold', 'cold', '#bfe6ff', 'storm', { fig: 'frost', size: 380, ms: 900 }),
  R('type:lightning', 3, '#ffffff', '#8fb8ff', 'hit.lightning', 'lightning', '#cfe0ff', 'storm', { add: true, size: 420, ms: 520 }),
  R('type:thunder', 4, '#ffffff', '#8fb8ff', 'hit.thunder', 'thunder', '#bcd6ff', 'storm', { fig: 'double', size: 420, ms: 700 }),
  R('type:acid', 12, '#f1ffb8', '#8fd42a', 'hit.acid', 'acid', '#cfe87a', 'teal', { size: 360, ms: 1100 }),
  R('type:poison', 13, '#d4f5a8', '#5a9c3f', 'hit.poison', 'poison', '#a8d88a', 'teal', { size: 300, ms: 1100 }),
  R('type:necrotic', 14, '#d8d8d2', '#6f6f6a', 'hit.necrotic', 'necrotic', '#c9c9c2', 'bone', { fig: 'drain', size: 420, ms: 1100 }),
  R('type:radiant', 15, '#fffbe6', '#ffd66a', 'hit.radiant', 'radiant', '#fff0b8', 'gold', { add: true, size: 460, ms: 820 }),
  R('type:psychic', 5, '#f0d8ff', '#9a5ae6', 'hit.psychic', 'psychic', '#d2a8ff', 'violet', { fig: 'ghost', add: true, size: 360, ms: 760 }),
  R('type:force', 4, '#ffffff', '#c9b8ff', 'hit.force', 'force', '#ddd0ff', 'violet', { size: 380, ms: 560 }),
  // then how it was delivered
  R('delivery:melee', 0, '#fff6e6', '#ff9d8a', 'hit.slashing', 'slashing', '#f3e6d0', 'crimson', { size: 340, ms: 380 }),
  R('delivery:ranged', 6, '#fff6e6', '#ffc9b0', 'hit.piercing', 'piercing', '#f3e6d0', 'crimson'),
  R('delivery:save', 1, '#f0d8ff', '#9a5ae6', 'hit.force', 'force', '#ddd0ff', 'violet'),
  // and something always plays
  R('any', 1, '#fff6e6', '#ffb9a0', 'hit.bludgeoning', 'bludgeoning', '#f3e6d0', 'crimson'),
];
const lastVariant: Record<string, number> = {};
export function match(labels: Labels, type?: DamageType): { r: Response; path: string[]; variant: number } {
  const tries: string[] = [];
  if (labels.spellId) tries.push(`spell:${labels.spellId}`);
  for (const t of labels.tags ?? []) tries.push(`tag:${t}`);
  if (type ?? labels.damageType) tries.push(`type:${type ?? labels.damageType}`);
  if (labels.delivery) tries.push(`delivery:${labels.delivery}`);
  tries.push('any');
  // a named spell only dresses its own damage type: Booming Blade's piercing part is still a cut
  const own: Record<string, DamageType> = { 'spell:green-flame-blade': 'fire', 'spell:booming-blade': 'thunder' };
  const path: string[] = [];
  for (const k of tries) {
    path.push(k);
    if (own[k] && type && own[k] !== type) continue;
    const r = LIBRARY.find((x) => x.key === k);
    if (r) {
      let v = Math.floor(Math.random() * 4);
      if (v === lastVariant[k]) v = (v + 1) % 4;      // never the same version twice running
      lastVariant[k] = v;
      return { r, path, variant: v };
    }
  }
  return { r: LIBRARY[LIBRARY.length - 1], path, variant: 0 };
}

const TYPE_TONE: Record<string, string> = { slashing: '#f3e6d0', piercing: '#f3e6d0', bludgeoning: '#e8d9bf', fire: '#ffb060', cold: '#bfe6ff', lightning: '#cfe0ff', thunder: '#bcd6ff', acid: '#cfe87a', poison: '#a8d88a', necrotic: '#c9c9c2', radiant: '#fff0b8', psychic: '#d2a8ff', force: '#ddd0ff' };
const kindOfDie = (sides: number): DieSpec['kind'] => (sides === 4 ? 'd4' : sides === 6 ? 'd6' : sides === 8 ? 'd8' : sides === 10 ? 'd10' : sides === 12 ? 'd12' : 'd20');

// ---------------------------------------------------------------- the director
export class StageDirector implements Director {
  private lastZone = '';
  private introDone = false;
  private acting: string | null = null;       // who has stepped out of place and must step back
  /** a blow that is wound up and waiting for its dice: it is let go the moment they settle */
  private blow: { actor: string; target: string | null; melee: boolean; released: boolean; heavy: boolean } | null = null;
  private lastView: GameView | null = null;
  constructor(private stage: Stage) {}

  private pace(ms: number): number { return ms / Math.max(0.5, ui.settings.speed); }
  private wait(ms: number): Promise<void> { return this.stage.wait(this.pace(ms)); }
  private get drama(): number { return ui.settings.drama; }

  /** where an effect on this figure should land, in world units: on the stage, or on its pinned scrap */
  private at(id: string, which: 'head' | 'chest' | 'feet' | 'hand' | 'top' | 'centre' = 'chest'): V2 {
    if (this.stage.visible(id)) return this.stage.point(id, which);
    const a = ui.anchors[id];
    return a ? this.stage.toWorld(a) : this.stage.toWorld({ x: this.stage.w - 110, y: 130 });
  }
  private screen(id: string, which: 'head' | 'chest' | 'feet' | 'hand' | 'top' | 'centre' = 'top'): V2 {
    if (this.stage.visible(id)) return this.stage.screenPoint(id, which);
    return ui.anchors[id] ?? { x: this.stage.w - 110, y: 130 };
  }
  private pan(id: string): number { const s = this.screen(id, 'centre'); return Math.max(-0.8, Math.min(0.8, (s.x / this.stage.w) * 2 - 1)); }
  private popAt(id: string, text: string, sub: string, kind: 'damage' | 'heal' | 'miss' | 'word' | 'crit' | 'learn', tone: string, big = false, ms = 1500): void {
    const s = this.screen(id, 'top');
    const half = Math.min(260, 40 + Math.max(text.length, sub.length) * (kind === 'learn' || kind === 'word' ? 6.2 : 9));
    ui.popup({ anchor: id, x: Math.min(this.stage.w - half - 16, Math.max(half + 16, s.x + (Math.random() - 0.5) * 30)), y: Math.max(150, s.y - 6), text, sub, kind, tone, big }, ms);
    if (!this.stage.visible(id)) ui.scrapHit = { id, n: ui.id() };
  }

  // ------------------------------------------------------------ view -> stage
  publish(view: GameView): void {
    this.lastView = view;
    ui.view = view;
    const zone = view.heroZone === BALCONY ? 'balcony' : 'tavern';
    if (this.lastZone && zone !== this.lastZone) { void this.stage.setZone(zone, true); }
    else if (!this.lastZone) void this.stage.setZone(zone, false);
    this.lastZone = zone;
    const states: FigState[] = Object.values(view.figures).map((f) => ({
      id: f.id, art: f.art, side: f.side, isHero: f.isHero, inShot: this.introDone && f.zoneId === view.heroZone, tier: f.reveal,
      dead: f.dead, down: f.down, active: f.active && view.phase !== 'title', stealth: f.stealth, restrained: f.conditions.includes('restrained') && !f.dead, dim: false,
    }));
    void this.stage.syncFigures(states);
    const mine = view.isPlayerTurn && view.phase !== 'victory' && view.phase !== 'defeat' && !view.hero.down;
    const shot = mine ? 'push' : 'wide';
    if (this.stage.shot !== shot) this.stage.setShot(shot);
    sound.tension(view.phase === 'reaction' ? 2 : mine ? 1 : 0);
  }

  askReaction(p: ReactionPrompt): Promise<string> {
    sound.play('reaction.open');
    this.stage.setDark(0.55, 200);
    this.stage.timeScale = 0.25;      // time holds
    const tick = setInterval(() => sound.play('reaction.tick', { gain: 0.6 }), 520);
    return ui.askReaction(p).then((id) => {
      clearInterval(tick);
      this.stage.timeScale = 1; this.stage.setDark(0, 250);
      sound.play(id === 'pass' ? 'ui.close' : 'reaction.take');
      return id;
    });
  }
  askChoice(p: ChoicePrompt): Promise<string> {
    sound.play('ui.open');
    return ui.askChoice(p).then((id) => { sound.play(id === 'keep' ? 'ui.close' : 'reaction.take'); return id; });
  }

  // ------------------------------------------------------------ beats
  async play(b: Beat): Promise<void> {
    const st = this.stage;
    switch (b.k) {
      case 'encounter_start': {
        ui.intro = true; ui.bannersShown = 0;
        sound.ambience(true);
        sound.play('paint');
        const reveal = st.revealPlace(this.pace(2300));
        await this.wait(500);
        ui.title({ text: b.place, sub: 'Tavern floor · Red Dusk', kind: 'place' }, 2400);
        sound.play('title');
        await reveal;
        // the cast paints in, one after another
        this.introDone = true;
        if (this.lastView) this.publish(this.lastView);
        const ids = Object.values(this.lastView?.figures ?? {}).filter((f) => f.zoneId === this.lastView!.heroZone).map((f) => f.id);
        for (const id of ids) { void st.paintIn(id); sound.play('reveal', { gain: 0.5, pan: this.pan(id) }); await this.wait(130); }
        await this.wait(500);
        st.windGust(1.2); sound.play('gust'); sound.play('cut');
        st.flashStage(60); st.kick(0.7);
        ui.title({ text: b.title, sub: 'Roll for initiative', kind: 'cut' }, 1700);
        await this.wait(1250);
        return;
      }
      case 'initiative': {
        ui.intro = false;
        const mine = b.rolls.find((r) => r.id === HERO);
        const hand = { x: st.w * 0.5, y: st.tableTop + 40 };
        let shown: Promise<void> | null = null;
        if (mine) {
          const hi = Math.max(...mine.d20s);
          let keptDone = false;
          const dice: DieSpec[] = mine.d20s.map((v) => { const kept = v === hi && !keptDone; if (kept) keptDone = true; return { kind: 'd20', value: v, kept, tone: 'crimson' }; });
          sound.play('dice.throw');
          shown = st.dice.roll({ dice, from: hand, to: { x: st.w * 0.5, y: st.tableTop * 0.62 }, size: 44, ms: this.pace(1100), onBounce: (_i, s) => sound.play('dice.bounce', { gain: s }) }).then(async () => {
            st.dice.mark(); sound.play('dice.settle');
            ui.readout = { id: ui.id(), x: st.w * 0.5, y: st.tableTop * 0.62 - 92, total: String(mine.total), label: 'Initiative', detail: `${mine.d20s.length > 1 ? mine.d20s.join(' / ') + ' → ' : ''}${hi} ${mine.bonus >= 0 ? '+' : '−'} ${Math.abs(mine.bonus)}`, versus: '', outcome: '', hero: true, who: 'You', small: false };
          });
        }
        for (let i = 0; i < b.order.length; i++) { ui.bannersShown = i + 1; sound.play('banner', { pan: (i / Math.max(1, b.order.length - 1)) * 1.2 - 0.6 }); await this.wait(140); }
        if (shown) await shown;
        await this.wait(900);
        ui.readout = null; st.dice.clear();
        await this.wait(200);
        return;
      }
      case 'round_start': {
        st.windGust(0.8); sound.play('round');
        ui.title({ text: `Round ${b.round}`, sub: '', kind: 'round' }, 1300);
        await this.wait(650);
        return;
      }
      case 'turn_start': {
        if (b.isHero) {
          sound.play('turn.you'); ui.tab = 'ready';
          ui.title({ text: 'Your turn', sub: '', kind: 'turn' }, 1200);
          st.windGust(0.5);
          await this.wait(620);
        } else {
          sound.play('turn.other', { pan: this.pan(b.id) });
          await this.wait(260);
        }
        return;
      }
      case 'turn_end': { await this.wait(120); return; }
      case 'idle': return;

      case 'windup': {
        const melee = b.labels.delivery === 'melee';
        const self = b.labels.delivery === 'self';
        this.acting = b.actorId; this.blow = null;
        if (!st.visible(b.actorId)) { ui.scrapHit = { id: b.actorId, n: ui.id() }; sound.play('cast', { pan: this.pan(b.actorId) }); await this.wait(240); return; }
        if (self) { st.hop(b.actorId, 14); sound.play('potion'); await this.wait(260); return; }
        const tgtOn = !!b.targetId && st.visible(b.targetId);
        // the camera leans toward the two of them; the blow is wound up and held until the dice speak
        const a = st.point(b.actorId, 'chest'), t = tgtOn ? st.point(b.targetId!, 'chest') : a;
        st.aim({ x: (a.x + t.x) / 2, y: (a.y + t.y) / 2 }, b.actorId === HERO ? 0.06 : 0.04, this.pace(320));
        this.blow = { actor: b.actorId, target: tgtOn ? b.targetId! : null, melee, released: false, heavy: b.labels.actorSize === 'large' };
        if (melee) {
          sound.play('step', { pan: this.pan(b.actorId), gain: 0.7 });
          await st.coil(b.actorId, this.pace(170));
        } else {
          st.setPose(b.actorId, b.labels.delivery === 'ranged' && !b.labels.school ? 'attack' : 'cast');
          st.hop(b.actorId, 10);
          sound.play('cast', { pan: this.pan(b.actorId) });
          await this.wait(200);
        }
        return;
      }

      case 'd20': {
        const hero = b.hero;
        const big = hero;
        const ref = b.targetId ?? b.who;
        const s = this.screen(ref, 'top');
        const to = big
          ? { x: Math.min(st.w - 220, Math.max(260, st.w * 0.5)), y: Math.max(170, st.tableTop - 78) }      // along the lip of the table
          : { x: Math.min(st.w - 120, Math.max(120, this.screen(b.who, 'top').x + (this.lastView?.figures[b.who]?.side === 'party' ? 70 : -70))), y: Math.max(120, this.screen(b.who, 'top').y - 34) };
        void s;
        const from = big ? { x: st.w * 0.5, y: st.tableTop + 30 } : this.screen(b.who, 'hand');
        // which die counts: the engine already chose; find it once
        let used = false;
        const dice: DieSpec[] = b.d20s.map((v) => { const kept = v === b.kept && !used; if (kept) used = true; return { kind: 'd20' as const, value: v, kept, tone: hero ? 'crimson' : this.lastView?.figures[b.who]?.side === 'party' ? 'teal' : 'bone' }; });
        if (hero) st.dice.goldPip = !!this.lastView?.stats.nat20Die;
        sound.play('dice.throw', { gain: big ? 1 : 0.5 });
        await st.dice.roll({ dice, from, to, size: big ? 46 : 22, ms: this.pace(big ? 820 : 460), onBounce: (_i, str) => sound.play('dice.bounce', { gain: str * (big ? 1 : 0.5), pan: (to.x / st.w) * 2 - 1 }) });
        st.dice.mark();
        sound.play('dice.settle', { gain: big ? 1 : 0.5 });
        const word = b.outcome === 'crit' ? 'Critical' : b.outcome === 'nat1' ? 'Natural 1' : b.outcome === 'hit' ? 'Hit' : b.outcome === 'miss' ? 'Miss' : b.outcome === 'pass' ? (b.purpose === 'save' ? 'Saved' : 'Passed') : b.outcome === 'fail' ? 'Failed' : '';
        const parts = [`${b.d20s.length > 1 ? b.d20s.join(' / ') + ' → ' : ''}${b.kept}`, b.bonus ? `${b.bonus > 0 ? '+' : '−'} ${Math.abs(b.bonus)}` : '', b.extra ? `${b.extra > 0 ? '+' : '−'} ${Math.abs(b.extra)}` : ''].filter(Boolean).join(' ');
        ui.readout = { id: ui.id(), x: to.x, y: to.y - (big ? 96 : 52), total: String(b.total), label: b.label, detail: parts, versus: b.versus != null && (b.knownVersus || b.purpose !== 'attack') ? `against ${b.versusLabel}` : b.purpose === 'attack' ? 'against AC ?' : '', outcome: word, hero, who: this.lastView?.figures[b.who]?.short ?? '', small: !big };
        if (b.outcome === 'crit') {
          // time holds, the stage is cut on the diagonal, a giant title slides through
          sound.play('crit.hold'); st.hitstop(this.pace(260));
          st.dice.flare(hero);
          await this.wait(260);
          sound.play('crit'); sound.play('cut');
          st.flashStage(90); st.kick(1.4 * this.drama);
          ui.title({ text: hero ? 'Natural 20' : 'Critical', sub: '', kind: 'crit' }, 1300);
          st.mark(0, { x: st.view.x, y: st.band().bottom + st.band().h * 0.5 }, st.band().w * 1.2, this.pace(520), '#fff6e6', '#ff9d8a', { rot: -0.52, power: 1.6, add: true, order: 70 });
          await this.wait(620);
        } else if (b.outcome === 'nat1') {
          sound.play('nat1'); st.dice.discard();
          await this.wait(big ? 520 : 320);
        } else {
          if (b.outcome === 'hit' || b.outcome === 'pass') st.dice.flare(false);
          await this.wait(big ? 360 : 220);
        }
        // the dice have spoken: the blow that was held is let go now, so the hit lands on this beat, not a second later
        const mine = this.blow && !this.blow.released && b.purpose === 'attack' && b.who === this.blow.actor && (b.outcome === 'hit' || b.outcome === 'crit');   // a miss may still be turned (Lucky), so it is let go by what follows
        if (mine) { st.dice.clear(180); await this.release(); ui.readout = null; }
        else { ui.readout = null; st.dice.clear(260); }
        return;
      }
      case 'boost': {
        const to = { x: Math.min(st.w - 220, Math.max(260, st.w * 0.52)), y: Math.max(150, st.tableTop * 0.56) };
        sound.play('lucky');
        const dice: DieSpec[] = b.kind === 'lucky' ? b.rolls.map((v) => ({ kind: 'd20' as const, value: v, kept: true, tone: 'gold' as const })) : b.rolls.map((v) => ({ kind: 'd4' as const, value: v, kept: true, tone: 'gold' as const }));
        await st.dice.roll({ dice, from: { x: st.w * 0.5, y: st.tableTop + 30 }, to, size: b.kind === 'lucky' ? 46 : 30, ms: this.pace(900), onBounce: (_i, s) => sound.play('dice.bounce', { gain: s }) });
        st.dice.flare(true); sound.play('dice.settle');
        ui.readout = { id: ui.id(), x: to.x, y: to.y - 96, total: String(b.total), label: b.label, detail: b.rolls.join(' + '), versus: '', outcome: b.outcome === 'hit' ? 'Hit' : b.outcome === 'crit' ? 'Critical' : b.outcome === 'pass' ? 'Passed' : 'Still a miss', hero: true, who: 'You', small: false };
        await this.wait(800);
        ui.readout = null; st.dice.clear(260);
        return;
      }

      case 'miss': {
        await this.release();
        const pan = this.pan(b.targetId);
        const chest = this.at(b.targetId, 'chest');
        if (b.why === 'shield') {
          sound.play('shield', { pan });
          void st.mark(8, chest, 330, this.pace(900), '#fff6e6', '#e9dcc0', { order: 56 });
          void st.mark(1, chest, 240, this.pace(420), '#fff6e6', '#ffe0a0', { add: true, order: 57 });
          this.popAt(b.targetId, 'Shield', 'The blow lands on paper', 'word', '#5fb3a8');
        } else if (b.why === 'parry') {
          sound.play('parry', { pan });
          void st.mark(1, this.at(b.targetId, 'hand'), 260, this.pace(420), '#ffffff', '#ffe0a0', { add: true });
          st.dodge(b.targetId);
          this.popAt(b.targetId, 'Parried', '', 'miss', '#efe6d2');
        } else if (b.why === 'dodge') {
          sound.play('dodge', { pan }); st.dodge(b.targetId);
          this.popAt(b.targetId, 'Turned aside', '', 'miss', '#efe6d2');
        } else {
          sound.play('miss', { pan });
          // the blade cuts empty air on its diagonal; the target leans away; dust scatters
          if (b.labels.delivery === 'melee') void st.mark(0, { x: chest.x + (Math.random() - 0.5) * 60, y: chest.y + 40 }, 300, this.pace(300), '#efe6d2', '#b8aa95', { rot: -0.6 + Math.random() * 0.4, power: 0.1 });
          st.dodge(b.targetId);
          void st.mark(11, this.at(b.targetId, 'feet'), 260, this.pace(620), '#efe6d2', '#b8aa95');
          this.popAt(b.targetId, b.labels.delivery === 'save' ? 'Shrugged off' : 'Miss', '', 'miss', '#efe6d2');
        }
        await this.wait(330);
        await this.stepBack();
        return;
      }

      case 'damage': {
        await this.damage(b);
        return;
      }

      case 'heal': {
        const p = this.at(b.targetId, 'chest');
        sound.play('heal', { pan: this.pan(b.targetId) });
        void st.mark(7, p, 300, this.pace(1100), '#fff0b8', '#e2c184', { add: true });
        st.trace(b.targetId, 'stitch', 0.5, 0);
        if (b.dice.length && b.dice[0].rolls.length && st.visible(b.targetId)) {
          const s = this.screen(b.targetId, 'top');
          void st.dice.roll({ dice: b.dice.flatMap((d) => d.rolls.map((v) => ({ kind: kindOfDie(d.sides), value: v, kept: true, tone: 'gold' as const }))).slice(0, 8), from: this.screen(b.actorId ?? b.targetId, 'hand'), to: { x: s.x, y: Math.max(120, s.y - 60) }, size: 16, ms: this.pace(520), spread: 38 })
            .then(() => this.wait(520)).then(() => st.dice.clear(240));
        }
        this.popAt(b.targetId, `+${b.amount}`, b.revived ? 'Back on your feet' : 'hit points', 'heal', '#e2c184', true);
        if (b.revived) { void st.paintIn(b.targetId); sound.play('reveal', { gain: 0.6 }); }
        await this.wait(620);
        await this.stepBack();
        return;
      }

      case 'condition': {
        const snd = b.id === 'restrained' ? 'web' : b.on ? 'buff' : 'ui.close';
        sound.play(snd, { pan: this.pan(b.targetId), gain: 0.7 });
        if (b.id === 'booming' && b.on) void st.mark(4, this.at(b.targetId, 'chest'), 300, this.pace(700), '#ffffff', '#8fb8ff', { power: 0.3 });
        this.popAt(b.targetId, b.label, '', 'word', b.on ? '#e2c184' : '#b8aa95');
        await this.wait(300);
        return;
      }
      case 'reaction_used': {
        this.popAt(b.who, b.name, b.verdict, 'word', '#5fb3a8', false, 1700);
        if (b.reactionId !== 'shield' && b.reactionId !== 'parry') sound.play('reaction.take', { pan: this.pan(b.who) });
        st.hop(b.who, 12);
        await this.wait(380);
        return;
      }
      case 'feature': {
        const tags = b.labels.tags ?? [];
        if (tags.includes('dash')) { sound.play('step'); void st.mark(11, this.at(b.who, 'feet'), 320, this.pace(600), '#efe6d2', '#b8aa95'); st.windGust(0.6); }
        else if (tags.includes('teleport')) { sound.play('teleport'); }
        else if (tags.includes('heal')) sound.play('heal');
        else if (tags.includes('dodge')) { sound.play('dodge'); st.hop(b.who, 8); }
        else { sound.play('buff', { pan: this.pan(b.who) }); void st.mark(7, this.at(b.who, 'chest'), 260, this.pace(800), '#fff0b8', '#e2c184', { add: true }); }
        this.popAt(b.who, b.name, b.text, 'word', '#e2c184', false, 1700);
        await this.wait(420);
        return;
      }
      case 'move': {
        if (b.how === 'engage') { sound.play('step', { pan: this.pan(b.who) }); st.hop(b.who, 10); void st.mark(11, this.at(b.who, 'feet'), 220, this.pace(500), '#efe6d2', '#b8aa95'); await this.wait(110); return; }
        if (b.how === 'disengage') { sound.play('dodge', { pan: this.pan(b.who) }); st.dodge(b.who); await this.wait(260); return; }
        if (b.who === HERO) {
          sound.play(b.how === 'teleport' ? 'teleport' : b.how === 'fly' ? 'fly' : 'step'); sound.play('paint', { gain: 0.6 });
          st.windGust(1);
          ui.title({ text: b.toZone === BALCONY ? 'The balcony' : 'The tavern floor', sub: b.toZone === BALCONY ? '15 ft up · half cover behind the rail' : 'Tables, stools, the long bar', kind: 'zone' }, 1900);
          await this.wait(1300);
        } else { sound.play('step', { pan: this.pan(b.who) }); await this.wait(360); }
        return;
      }
      case 'reveal': {
        sound.play('reveal'); st.windGust(1); sound.play('gust', { gain: 0.6 });
        const name = this.lastView?.figures[b.id]?.name ?? '';
        this.popAt(b.id, b.stage === 2 ? name : 'Something up there', b.stage === 2 ? 'Now you see it clearly' : b.why === 'acted' ? 'It shows itself' : '', 'learn', '#efe6d2', false, 2000);
        await this.wait(b.stage === 2 ? 900 : 520);
        return;
      }
      case 'learn': { sound.play('learn', { pan: this.pan(b.id) }); this.popAt(b.id, b.fact, 'Worked out from the blows', 'learn', '#e2c184', false, 1900); await this.wait(380); return; }
      case 'narrate': return;

      case 'death': {
        const pan = this.pan(b.id);
        // the killing blow: time slows for half a breath, then the figure is torn from the page
        st.hitstop(this.pace(300 * this.drama)); st.flashStage(70); st.kick(1.2 * this.drama);
        sound.duck(0.4, 700);
        await this.wait(120);
        sound.play('tear', { pan });
        st.windGust(1.1);
        this.popAt(b.id, 'Out of the fight', '', 'word', '#efe6d2', this.stage.visible(b.id), 1600);
        if (st.visible(b.id)) {
          st.setPose(b.id, 'hurt');
          // scraps of the page fly up as the figure is torn out of it
          void st.mark(17, this.at(b.id, 'chest'), 620, this.pace(1100), '#efe6d2', '#b9ab92', { order: 58 });
          await st.tearAway(b.id);
        } else await this.wait(600);
        await this.stepBack();
        return;
      }
      case 'down': {
        sound.play('down', { pan: this.pan(b.id) });
        st.setPose(b.id, 'hurt');
        this.popAt(b.id, b.id === HERO ? 'You are down' : 'Down', 'Death saves begin', 'crit', '#e2535b', true, 1900);
        st.kick(0.8);
        await this.wait(700);
        await this.stepBack();
        return;
      }
      case 'death_save': {
        const good = b.d20 >= 10;
        sound.play(good ? 'buff' : 'down', { pan: this.pan(b.id), gain: 0.8 });
        this.popAt(b.id, String(b.d20), `Death save · ${b.verdict}`, good ? 'heal' : 'crit', good ? '#e2c184' : '#e2535b', true, 1800);
        if (good) st.trace(b.id, 'stitch', 0.5, 0);
        await this.wait(700);
        return;
      }
      case 'victory': {
        ui.readout = null; st.dice.clear();
        st.setShot('wide');
        sound.duck(0.2, 1200);
        await this.wait(500);
        sound.play('victory');
        ui.title({ text: 'The Anchor is yours', sub: 'The marks of the fight stay on the stage', kind: 'victory' }, 3200);
        for (const f of Object.values(this.lastView?.figures ?? {})) if (!f.dead && st.visible(f.id)) st.setPose(f.id, 'ready');
        await this.wait(1800);
        return;
      }
      case 'defeat': {
        sound.play('defeat'); st.setDark(0.8, 2400);
        ui.title({ text: 'The room goes dark', sub: '', kind: 'defeat' }, 3600);
        await this.wait(2200);
        return;
      }
      case 'undo': {
        sound.play('undo');
        st.rewindTo(b.toSeq);
        for (const f of Object.values(this.lastView?.figures ?? {})) if (!f.dead) { st.restore(f.id); st.setPose(f.id, 'ready'); }
        st.windGust(-0.6);
        await this.wait(260);
        return;
      }
    }
  }

  /** let the wound-up blow go: the pose changes on the same frame the figure crosses the gap */
  private async release(): Promise<void> {
    const bl = this.blow; if (!bl || bl.released) return; bl.released = true;
    if (!bl.melee || !this.stage.visible(bl.actor)) return;
    sound.play(bl.heavy ? 'swing.heavy' : 'swing', { pan: this.pan(bl.actor) });
    this.stage.setPose(bl.actor, 'attack');
    if (this.stage.onePicture) {
      // no attack picture: the swing itself is drawn, a crescent of light in front of the figure
      const st = this.stage; const top = st.point(bl.actor, 'top'), feet = st.point(bl.actor, 'feet'), chest = st.point(bl.actor, 'chest');
      const hgt = Math.min(520, Math.max(160, top.y - feet.y)); const dir = this.lastView?.figures[bl.actor]?.side === 'party' ? 1 : -1;
      setTimeout(() => { void st.mark(18, () => { const c = st.point(bl.actor, 'chest'); return { x: c.x + dir * hgt * 0.3, y: c.y + hgt * 0.04 }; }, hgt * 1.05, this.pace(240), '#fff6e6', '#e2c184', { add: true, rot: dir > 0 ? 0 : Math.PI, order: 57 }); }, 30);
      void chest;
    }
    await this.stage.lunge(bl.actor, bl.target);
  }
  private async stepBack(): Promise<void> {
    const id = this.acting; this.acting = null; this.blow = null;
    this.stage.aim(null, 0, 460);
    if (!id) return;
    const alive = !this.lastView?.figures[id]?.dead;
    if (alive) this.stage.setPose(id, 'ready');
    await this.stage.settle(id);
  }

  /** every kind of damage does something of its own to the paper */
  private async damage(b: Extract<Beat, { k: 'damage' }>): Promise<void> {
    const st = this.stage;
    const pan = this.pan(b.targetId);
    const power = Math.min(1.6, 0.35 + b.frac * 3.2) * (b.crit ? 1.5 : 1) * this.drama;
    const onStage = st.visible(b.targetId);
    const chest = this.at(b.targetId, 'chest');
    const parts: DamagePart[] = b.parts.filter((p) => p.amount > 0);
    const main = [...parts].sort((x, y) => y.amount - x.amount)[0] ?? b.parts[0];
    const picks = parts.map((p) => ({ p, m: match(b.labels, p.type) }));
    ui.matchLine = picks.map((x) => `${x.p.type} → ${x.m.path.join(' → ')} (version ${x.m.variant + 1})`).join('   ·   ');

    // a bolt travels first when it was thrown or cast from afar
    if (b.actorId && (b.labels.delivery === 'ranged' || b.labels.delivery === 'spell-attack' || b.labels.delivery === 'area') && b.actorId !== b.targetId) {
      const r = match(b.labels, main?.type).r;
      await st.bolt(this.at(b.actorId, 'hand'), chest, this.pace(240), r.a, r.b, b.labels.delivery === 'area' ? 240 : 170);
    }

    await this.release();
    // the impact: the struck figure is line art for two frames; a big blow turns the whole stage to two tones and holds
    const big = b.crit || b.killed || b.dropped || power > 0.95;
    const stop = this.pace(big ? 120 + Math.min(1.5, power) * 45 : 50 + power * 40);
    if (onStage) { st.flash(b.targetId, big ? stop : 60); st.recoil(b.targetId, 0.5 + power * 0.6); st.setPose(b.targetId, 'hurt'); }
    else ui.scrapHit = { id: b.targetId, n: ui.id() };
    if (onStage && big) st.impactFrame(chest, stop, b.targetId);      // held for exactly as long as time is held
    if (power > 0.6 || big) st.hitstop(stop);
    st.punch(0.025 + Math.min(1.4, power) * 0.04);
    st.kick(0.3 + power * 0.8);
    if (b.crit) st.flashStage(60);

    // each part lands in turn, a few frames apart
    picks.forEach(({ p, m }, i) => {
      const r = m.r;
      const jitter = { x: chest.x + (Math.random() - 0.5) * 50 + i * 16, y: chest.y + (Math.random() - 0.5) * 40 };
      const rot = r.mark === 0 ? [-0.62, 0.5, -0.2, 0.85][m.variant] : r.mark === 6 ? (this.lastView?.figures[b.targetId]?.side === 'party' ? 3.14 : 0) : r.mark === 2 || r.mark >= 12 ? 0 : Math.random() * 6.28;   // fire rises, acid drips, light falls: those stay upright
      setTimeout(() => {
        sound.play(r.sound, { pan, gain: Math.min(1.2, 0.6 + power * 0.5) * (b.resisted ? 0.55 : 1) });
        void st.mark(r.mark, jitter, r.size * (0.7 + power * 0.5) * (b.resisted ? 0.6 : 1) * (b.crit ? 1.5 : 1), this.pace(r.ms), r.a, r.b, { rot, power, add: r.add });
        if (r.mark === 0 || r.mark === 6 || r.mark === 9) void st.mark(1, jitter, 150 + power * 110, this.pace(300), '#fff6e6', r.b, { add: true, rot: Math.random() * 6.28 });   // steel and fists throw a spark; the elements bring their own shape
        if (onStage) {
          if (r.fig === 'ghost') st.ghost(b.targetId);
          if (r.fig === 'double') { st.doublePrint(b.targetId); st.kick(0.6 + power); }
          if (r.fig === 'frost') st.frost(b.targetId);
          if (r.fig === 'drain') st.drain(b.targetId);
          st.trace(b.targetId, r.trace, Math.min(1, power), b.seq);
        }
        if (b.labels.tags?.includes('flask') || (p.type === 'fire' && b.labels.delivery === 'area')) st.floorTrace(this.at(b.targetId, 'feet'), 'fire', 260, b.seq);
      }, this.pace(i * 110));
    });

    // Sneak Attack: one more cut from the side nobody was watching, and the extra dice fan out
    if (b.sneak) {
      setTimeout(() => { sound.play('cut', { pan }); void st.mark(0, { x: chest.x - 20, y: chest.y - 30 }, 420, this.pace(300), '#fff6e6', '#e2535b', { rot: 0.95, power: 1.1, add: true }); }, this.pace(parts.length * 110 + 60));
    }
    // the dice that made the number, thrown small beside the target (the hero's own rolls only: it is his table)
    const dice = parts.flatMap((p) => p.dice.flatMap((d) => d.rolls.map((v) => ({ kind: kindOfDie(d.sides), value: v, kept: true, tone: match(b.labels, p.type).r.die })))).slice(0, 10) as DieSpec[];
    if (dice.length && b.actorId === HERO) {
      const s = this.screen(b.targetId, 'top');
      void st.dice.roll({ dice, from: this.screen(HERO, 'hand'), to: { x: Math.max(120, Math.min(st.w - 120, s.x)), y: Math.max(96, s.y - 74) }, size: 17, ms: this.pace(460), spread: 40, onBounce: (_i, str) => sound.play('dice.bounce', { gain: str * 0.35, pan }) })
        .then(() => this.wait(900)).then(() => st.dice.clear(260));
    }
    // the number, and what it was made of
    const sub = parts.length > 1 || b.sneak ? parts.map((p) => `${p.amount} ${p.label === 'Sneak Attack' ? 'Sneak Attack' : p.type}`).join(' · ') : `${main?.type ?? ''}${b.resisted ? ' · resisted' : b.halved ? ' · halved' : b.immune ? ' · immune' : b.vulnerable ? ' · vulnerable' : ''}`;
    this.popAt(b.targetId, b.immune ? 'Immune' : String(b.total), sub, b.crit ? 'crit' : 'damage', TYPE_TONE[main?.type ?? 'slashing'] ?? '#efe6d2', true, b.crit ? 2000 : 1650);
    await this.wait(b.crit ? 760 : 430 + parts.length * 70);
    if (onStage && !b.killed && !b.dropped) st.setPose(b.targetId, 'ready');
    await this.stepBack();
  }
}
