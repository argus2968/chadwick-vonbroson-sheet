// Turns what the game reports into what happens in the picture. It reads the game and never writes it.
// The game arrives as frames: one thing that happened, in order, each with what it changed. A frame's change is shown the
// moment its beat starts to play, so a wound appears as the blow lands and never before. When everything sent has been
// played, the screen is set to the state the host says is true, so the two can never drift apart.
import type { Beat, DamageType, Frame, GameView } from './contract';
import type { LivingPainting } from './painting/LivingPainting';
import type { Figures } from './cards/Figures';
import type { Dice, DieSpec } from './dice/Dice';

/** the big roll, read out: the die, what is added, what that makes, what it means */
export interface Readout { id: number; label: string; total: string; detail: string; outcome: string; bad: boolean; crit: boolean }
/** a word or a number over a creature card */
export interface Pop { target: string; text: string; sub: string; tone: string; kind: 'dmg' | 'crit' | 'miss' | 'heal' | 'word' }
/** the lettering the director asks for. The shell draws it; the stage only says when. */
export interface Lettering {
  say(text: string, kind: 'round' | 'turn' | 'crit' | 'victory', ms: number): void;
  pop(p: Pop, ms?: number): void;
  readout(r: Readout | null): void;
  /** you were hit: your own sheet takes the blow */
  hit(): void;
}

class Dropped extends Error {}
const kindOf = (sides: number): DieSpec['kind'] => (sides === 4 ? 'd4' : sides === 6 ? 'd6' : sides === 8 ? 'd8' : sides === 10 ? 'd10' : sides === 12 ? 'd12' : 'd20');
const DIE: Record<DamageType, string> = { slashing: 'crimson', piercing: 'crimson', bludgeoning: 'crimson', fire: 'ember', cold: 'storm', lightning: 'storm', thunder: 'storm', force: 'storm', psychic: 'violet', necrotic: 'violet', acid: 'teal', poison: 'teal', radiant: 'gold' };
const signed = (n: number) => `${n > 0 ? '+' : '−'} ${Math.abs(n)}`;

export class Director {
  /** what is on the screen right now */
  view: GameView | null = null;
  /** called every time what is on the screen changes */
  onView: ((v: GameView) => void) | null = null;
  private lp: LivingPainting; private figs: Figures; private dice: Dice; private say: Lettering;
  private queue: Frame[] = []; private truth: GameView | null = null; private running = false; private epoch = 0; private lastSeq = -1; private rid = 0;
  private timers: { left: number; done: (ok: boolean) => void }[] = []; private conds: { ok: () => boolean; done: (ok: boolean) => void }[] = [];

  constructor(lp: LivingPainting, figs: Figures, dice: Dice, lettering: Lettering) { this.lp = lp; this.figs = figs; this.dice = dice; this.say = lettering; }
  /** something is still being played */
  get busy(): boolean { return this.running; }

  // ------------------------------------------------------------ what the host sends
  /** a whole new state (the start, a reconnect): whatever was being played is dropped */
  snapshot(view: GameView): void {
    this.epoch++; this.queue.length = 0; this.truth = null; this.running = false; this.lastSeq = view.seq;
    for (const t of this.timers.splice(0)) t.done(false); for (const c of this.conds.splice(0)) c.done(false);
    this.say.readout(null); this.dice.sweep(); this.lp.setHush(false); this.figs.acting = this.figs.speaking = null;
    this.set(view);
  }
  /** more of the story, in order, and the state it ends in */
  push(frames: Frame[], view: GameView): void {
    for (const f of frames) if (f.seq > this.lastSeq) { this.queue.push(f); this.lastSeq = f.seq; }
    this.truth = view; if (!this.running) void this.run();
  }
  /** hurry whatever is being waited on (a line being read, a pause) */
  hurry(): void { for (const t of this.timers) t.left = Math.min(t.left, 60); }
  private set(v: GameView): void { this.view = v; this.onView?.(v); }
  private async run(): Promise<void> {
    this.running = true; const ep = this.epoch;
    try {
      while (this.queue.length) {
        const f = this.queue.shift()!;
        await this.until(() => this.lp.atHome || f.beat.k === 'scene_change');       // the story only goes on while you are in the place it is happening
        if (f.patch && this.view) this.set({ ...this.view, ...f.patch });
        await this.play(f.beat);
      }
      if (this.truth) { this.set(this.truth); this.truth = null; }
    } catch (e) { if (!(e instanceof Dropped)) console.error(e); }
    if (ep === this.epoch) { this.running = false; if (this.queue.length) void this.run(); }
  }

  // ------------------------------------------------------------ time, as the picture keeps it
  /** called once for every frame the picture draws: when the picture is not being drawn, the story waits */
  tick(dt: number): void {
    const rate = 1 + Math.min(2, this.queue.length/12);      // a long backlog is played faster
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; t.left -= dt*1000*rate; if (t.left <= 0) { this.timers.splice(i, 1); t.done(true); } }
    for (let i = this.conds.length - 1; i >= 0; i--) if (this.conds[i].ok()) { const c = this.conds[i]; this.conds.splice(i, 1); c.done(true); }
  }
  private wait(ms: number): Promise<void> { return new Promise((res, rej) => this.timers.push({ left: ms, done: (ok) => (ok ? res() : rej(new Dropped())) })); }
  private until(ok: () => boolean): Promise<void> { return ok() ? Promise.resolve() : new Promise((res, rej) => this.conds.push({ ok, done: (k) => (k ? res() : rej(new Dropped())) })); }
  private later(ms: number, fn: () => void): void { this.wait(ms).then(fn, () => {}); }
  private hush(on: boolean): void { this.lp.setHush(on); }
  private async rollBig(dice: DieSpec[]): Promise<void> { this.hush(true); const ep = this.epoch; await this.dice.roll(dice, { size: 1 }); if (ep !== this.epoch) throw new Dropped(); this.dice.mark(); }
  private kept(d20s: number[], kept: number, tone: string): DieSpec[] { let used = false; return d20s.map((v) => { const k = v === kept && !used; if (k) used = true; return { kind: 'd20' as const, value: v, kept: k, tone }; }); }

  // ------------------------------------------------------------ one thing that happened
  private async play(b: Beat): Promise<void> {
    const f = this.figs, d = this.dice, say = this.say; const me = this.view?.hero.id ?? '';
    switch (b.k) {
      case 'scene_change': { await this.until(() => this.lp.atHome); await this.wait(500); return; }      // the walk there is the painting's own
      case 'encounter_start': { say.say(b.title, 'round', 1500); this.lp.blow(0.9); await this.wait(1300); return; }
      case 'encounter_end': { if (b.outcome === 'fled') say.say('You got away', 'round', 1800); else if (b.outcome === 'ended') say.say('It is over', 'round', 1800); await this.wait(900); return; }
      case 'initiative': {
        const mine = b.rolls.find((r) => r.id === me); if (!mine) return;
        await this.rollBig(this.kept(mine.d20s, mine.kept, 'crimson'));
        say.readout({ id: ++this.rid, label: 'Initiative', total: String(mine.total), detail: `${mine.kept}|${signed(mine.bonus)}`, outcome: '', bad: false, crit: false });
        await this.wait(1300); say.readout(null); d.clear(); this.hush(false);
        return;
      }
      case 'round_start': { say.say(`Round ${b.round}`, 'round', 1000); await this.wait(560); return; }
      case 'turn_start': { f.acting = b.isHero ? null : b.id; if (b.isHero) { say.say('Your turn', 'turn', 1100); await this.wait(420); } else await this.wait(340); return; }
      case 'turn_end': { f.acting = null; await this.wait(100); return; }
      case 'windup': { if (b.actorId !== me) await this.wait(260); return; }
      case 'd20': {
        const word = b.outcome === 'crit' ? 'Critical' : b.outcome === 'nat1' ? 'Natural 1' : b.outcome === 'hit' ? 'Hit' : b.outcome === 'miss' ? 'Miss' : b.outcome === 'pass' ? (b.purpose === 'save' ? 'Saved' : 'Passed') : b.outcome === 'fail' ? 'Failed' : '';
        const bad = b.outcome === 'miss' || b.outcome === 'nat1' || b.outcome === 'fail';
        if (b.hero) {
          await this.rollBig(this.kept(b.d20s, b.kept, b.labels.damageType ? DIE[b.labels.damageType] : 'crimson'));
          // the die is read, then what you add to it, then what that makes, then what it means
          say.readout({ id: ++this.rid, label: b.label, total: String(b.total), outcome: word, bad, crit: b.outcome === 'crit',
            detail: [String(b.kept), b.bonus ? signed(b.bonus) : '', b.extra ? signed(b.extra) : ''].filter(Boolean).join('|') + (b.versus != null && (b.knownVersus || b.purpose !== 'attack') ? `|against ${b.versusLabel}` : '') });
          await this.wait(1150);
          if (b.outcome === 'crit') { d.flare(true); this.lp.blow(1.4); say.say('Natural 20', 'crit', 1300); await this.wait(900); }
          else if (b.outcome === 'nat1') await this.wait(600);
          else { if (!bad) d.flare(false); await this.wait(650); }
          say.readout(null); d.clear(); this.hush(false);
        } else {
          const side = this.view?.figures[b.who]?.side;
          void d.roll(this.kept(b.d20s, b.kept, side === 'hostile' ? 'bone' : 'storm'), { size: 0.62, quick: true }).then(() => { d.mark(); this.later(700, () => d.clear()); });
          await this.wait(560);
          say.pop({ target: b.who, text: String(b.total), sub: word, tone: bad ? '#cfc4b0' : '#fff4dc', kind: 'word' }, 1200);
          await this.wait(600);
        }
        return;
      }
      case 'boost': {
        await this.rollBig(b.rolls.map((v) => ({ kind: b.kind === 'lucky' ? 'd20' as const : 'd4' as const, value: v, kept: true, tone: 'gold' })));
        d.flare(true);
        say.readout({ id: ++this.rid, label: b.label, total: String(b.total), detail: b.rolls.join('|+ '), outcome: b.outcome === 'hit' ? 'Hit' : b.outcome === 'crit' ? 'Critical' : b.outcome === 'pass' ? 'Passed' : 'Still a miss', bad: b.outcome === 'miss' || b.outcome === 'fail', crit: false });
        await this.wait(1500); say.readout(null); d.clear(); this.hush(false);
        return;
      }
      case 'miss': {
        f.dodge(b.targetId);
        say.pop({ target: b.targetId, text: b.why === 'shield' ? 'Shield' : b.why === 'parry' ? 'Parried' : b.why === 'dodge' ? 'Turned aside' : b.labels.delivery === 'save' ? 'Shrugged off' : 'Miss', sub: '', tone: '#fff4dc', kind: 'miss' }, 1300);
        await this.wait(500);
        return;
      }
      case 'damage': {
        const parts = b.parts.filter((p) => p.amount > 0); const main = [...parts].sort((x, y) => y.amount - x.amount)[0] ?? b.parts[0];
        const power = Math.min(1.5, 0.35 + b.frac*3)*(b.crit ? 1.4 : 1);
        const land = () => { f.strike(b.targetId, power); if (b.targetId === me) say.hit(); this.lp.blow(0.3 + power*0.5); };
        land(); parts.slice(1).forEach((_, i) => this.later((i + 1)*150, land));
        const dice = parts.flatMap((p) => p.dice.flatMap((x) => x.rolls.map((v) => ({ kind: kindOf(x.sides), value: v, kept: true, tone: DIE[p.type] ?? 'crimson' })))).slice(0, 8);
        if (dice.length && b.actorId === me) void d.roll(dice, { size: 0.5, quick: true }).then(() => this.later(1100, () => d.clear()));
        const sub = parts.length > 1 ? parts.map((p) => `${p.amount} ${p.label === 'Sneak Attack' ? 'sneak attack' : p.type}`).join(', ') : `${main?.type ?? ''}${b.resisted ? ', resisted' : b.halved ? ', halved' : b.immune ? ', immune' : b.vulnerable ? ', doubled' : ''}`;
        say.pop({ target: b.targetId, text: b.immune ? 'Immune' : String(b.total), sub, tone: '#c8102a', kind: b.crit ? 'crit' : 'dmg' }, b.crit ? 2100 : 1800);
        await this.wait(b.crit ? 850 : 560 + parts.length*90);
        return;
      }
      case 'heal': { say.pop({ target: b.targetId, text: `+${b.amount}`, sub: b.revived ? 'back on their feet' : 'healed', tone: '#e2c184', kind: 'heal' }); await this.wait(420); return; }
      case 'condition': { if (b.on) say.pop({ target: b.targetId, text: b.label, sub: '', tone: '#8fe0d2', kind: 'word' }, 1400); await this.wait(240); return; }
      case 'reaction_used': { say.pop({ target: b.who, text: b.name, sub: b.verdict, tone: '#8fe0d2', kind: 'word' }, 1700); await this.wait(380); return; }
      case 'feature': { say.pop({ target: b.who, text: b.name, sub: b.text, tone: '#e2c184', kind: 'word' }, 1600); await this.wait(320); return; }
      case 'move': {
        if (b.who === me && b.how !== 'engage' && b.how !== 'disengage') { this.lp.blow(0.8); const z = this.view?.zones.find((x) => x.id === b.toZone); if (z) say.say(z.name, 'round', 1500); await this.wait(800); } else await this.wait(140);
        return;
      }
      case 'reveal': { say.pop({ target: b.id, text: b.stage === 2 ? 'Seen' : 'Something there', sub: '', tone: '#fff4dc', kind: 'word' }, 1600); await this.wait(560); return; }
      case 'learn': { say.pop({ target: b.id, text: b.fact, sub: 'worked out from the blows', tone: '#e2c184', kind: 'word' }, 1900); await this.wait(320); return; }
      case 'death': { this.lp.blow(1.0); say.pop({ target: b.id, text: 'Out of the fight', sub: '', tone: '#fff4dc', kind: 'word' }, 1700); await this.wait(1200); return; }
      case 'out': { say.pop({ target: b.id, text: b.why === 'fled' ? 'Gone' : 'Gives up', sub: '', tone: '#fff4dc', kind: 'word' }, 1700); await this.wait(700); return; }
      case 'down': { say.pop({ target: b.id, text: b.id === me ? 'You are down' : 'Down', sub: 'death saves begin', tone: '#ff5964', kind: 'crit' }, 1900); await this.wait(700); return; }
      case 'death_save': { say.pop({ target: b.id, text: String(b.d20), sub: `death save, ${b.verdict}`, tone: b.d20 >= 10 ? '#e2c184' : '#ff5964', kind: 'crit' }, 1800); await this.wait(800); return; }
      case 'victory': { this.lp.blow(1.6); say.say('The fight is yours', 'victory', 4200); await this.wait(1700); return; }
      case 'defeat': { say.say('Everything goes dark', 'victory', 4200); await this.wait(1700); return; }
      case 'undo': { say.say('Taken back', 'round', 900); await this.wait(300); return; }
      case 'narrate': { await this.wait(Math.min(2600, 500 + b.text.length*22)); return; }
      case 'speak': { f.speaking = b.speakerId; await this.wait(Math.min(6000, 900 + b.text.length*45)); f.speaking = null; return; }
      default: return;      // a beat this screen does not know is skipped, never an error
    }
  }
}
