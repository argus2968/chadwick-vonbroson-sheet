// The table referee: runs one fight on top of @chadwick/core.
// The engine owns every rule and every die. This layer only sequences turns,
// calls the engine in the right order, and reports what happened as beats.
import * as C from '@chadwick/core';
import { buildCampaign, HERO, GARRICK, ELF, FLOOR, BALCONY, CELLAR, GM, type Camp, type Cast } from './setup';
import { figureArt, narrate, ZONE_NAMES, SPELL_SCHOOL, ATTACK_CARDS } from './content';
import { buildCards, buildHeroView } from './cards';
import type {
  Beat, ChoicePrompt, DamagePart, DamageType, DicePart, Director, FigureView, GameView, HealthTier, Labels,
  LogEntry, Phase, ReactionOption, ReactionPrompt, ZoneView,
} from './types';

type Any = any;

export interface Aux {
  foeReaction: Record<string, boolean>;
  reveal: Record<string, 0 | 1 | 2>;
  acLo: Record<string, number>;
  acHi: Record<string, number>;
  booming: Record<string, string>;          // target -> who cast it
  sliver: Record<string, boolean>;          // target has -1d4 on its next save
  attackedThisTurn: string[];
  moveLeft: number;
  dashed: boolean;
  aimed: boolean;
  helped: Record<string, boolean>;
  blessed: string[];
  aggro: Record<string, Record<string, number>>;
  notches: Record<string, number>;
  foeDodging: Record<string, boolean>;
  rayUses: number;
  flaskReady: boolean;
  yielded: string[];
  stats: { dealt: number; taken: number; crits: number; kills: string[]; nat20Die: boolean; rounds: number };
}

const freshAux = (): Aux => ({
  foeReaction: {}, reveal: {}, acLo: {}, acHi: {}, booming: {}, sliver: {}, attackedThisTurn: [], moveLeft: 30, dashed: false, aimed: false,
  helped: {}, blessed: [], aggro: {}, notches: {}, foeDodging: {}, rayUses: 2, flaskReady: true, yielded: [],
  stats: { dealt: 0, taken: 0, crits: 0, kills: [], nat20Die: false, rounds: 1 },
});

interface Snapshot { camp: Camp; aux: Aux; logLen: number; narration: string; seq: number }

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

/** What kind of creature this is, from its stat block: the subtype where it says more (goblinoid), else the type. */
const BLOCKS: Any[] = [(C as Any).CAPTAIN_VANE_STATBLOCK, (C as Any).RED_SASH_CUTTHROAT_STATBLOCK, (C as Any).DOCKSIDE_GOBLIN_HEXER_STATBLOCK, (C as Any).SHADOWED_BALCONY_LOOKOUT_STATBLOCK].filter(Boolean);
function creatureKind(c: Any): string {
  if (c.kind === 'pc') return 'humanoid';
  const b = BLOCKS.find((x) => x.id === c.statblockId);
  const sub = String(b?.subtype ?? '');
  return /goblin/i.test(sub) ? 'goblinoid' : String(b?.creatureType ?? 'humanoid');
}

export class Referee {
  camp!: Camp;
  cast!: Cast;
  phase: Phase = 'boot';
  aux: Aux = freshAux();
  log: LogEntry[] = [];
  narration = '';
  reaction: ReactionPrompt | null = null;
  choice: ChoicePrompt | null = null;
  undoStack: Snapshot[] = [];
  seq = 0;
  private logId = 0;
  private gen = 0;          // bumps on restart so stale async flows stop

  constructor(public dir: Director, public rng: () => number = Math.random) {}

  // ------------------------------------------------------------ engine access
  get enc(): Any { return this.camp.encounter!; }
  comb(id: string): Any { return this.enc.combatants[id]; }
  get spatial(): Any { return (this.camp.scenes as Any)[this.camp.activeSceneId].spatial; }
  place(id: string): Any { return this.spatial.placements[id] ?? { zoneId: FLOOR, engagedWith: [], cover: 'none', elevation: 0 }; }
  zoneOf(id: string): string { return this.place(id).zoneId; }
  hero(): Any { return this.camp.party[HERO]; }
  isPc(id: string): boolean { return !!this.camp.party[id]; }
  side(id: string): 'party' | 'hostile' { return this.comb(id)?.side === 'party' ? 'party' : 'hostile'; }
  dead(id: string): boolean { const c = this.comb(id); return !c || c.deathSaves?.dead === true || (!c.usesDeathSaves && c.hp <= 0); }
  down(id: string): boolean { const c = this.comb(id); return !!c && c.usesDeathSaves && c.hp <= 0 && !c.deathSaves.dead; }
  alive(id: string): boolean { return !!this.comb(id) && !this.dead(id) && !this.aux.yielded.includes(id); }
  up(id: string): boolean { return this.alive(id) && !this.down(id); }
  ids(side: 'party' | 'hostile'): string[] { return Object.keys(this.enc.combatants).filter((id) => this.side(id) === side); }
  foes(): string[] { return this.ids('hostile').filter((id) => this.alive(id)); }
  allies(): string[] { return this.ids('party').filter((id) => this.up(id)); }
  engaged(id: string): string[] { return (this.place(id).engagedWith as string[]).filter((o) => this.up(o) && this.side(o) !== this.side(id) && this.zoneOf(o) === this.zoneOf(id)); }
  ac(id: string): number { const c = this.comb(id); return (C as Any).effectiveAc(c, (C as Any).activeEffectAcBonus(this.enc.timedEffects, id)).total; }
  name(id: string): string { return this.comb(id)?.name ?? id; }
  short(id: string): string { return figureArt(id, this.name(id)).short; }
  activeId(): string | null { return this.enc.order[this.enc.turnIndex]?.combatantId ?? null; }
  hasCondition(id: string, cond: string): boolean { return (this.comb(id)?.conditions ?? []).includes(cond); }

  run(cmd: Any): Any {
    let o: Any;
    try { o = C.dispatchAction(this.camp, GM, cmd, this.rng); }
    catch (e: Any) { return { ok: false, error: String(e?.message ?? e), events: [], warnings: [], summary: '' }; }
    if (o.ok) this.camp = o.campaign;
    return o;
  }
  cc(heroId: string, commandName: string, args?: Any): Any {
    return this.run({ type: 'party:character_command', heroId, commandName, args });
  }
  rollDie(sides: number): number { return Math.floor(this.rng() * sides) + 1; }

  // ------------------------------------------------------------ beats and log
  private async play(beat: Beat): Promise<void> { await this.dir.play(beat); }
  publish(): void { this.dir.publish(this.buildView()); }
  say(text: string): void { this.narration = text; }
  addLog(who: string, text: string, tone: LogEntry['tone'] = 'info', detail?: string): void {
    this.log.push({ id: ++this.logId, round: this.enc?.round ?? 1, who, text, tone, detail, at: Date.now() });
    if (this.log.length > 240) this.log.splice(0, this.log.length - 240);
  }
  private nar(kind: string, v: Record<string, string>): string { const t = narrate(kind, v, this.rng); this.say(t); return t; }
  private labelName(id: string): string { return id === HERO ? 'You' : this.short(id); }

  // ------------------------------------------------------------ lifecycle
  boot(): void {
    const { camp, cast } = buildCampaign(this.rng);
    this.camp = camp; this.cast = cast;
    this.aux = freshAux();
    this.aux.reveal[cast.goblin] = 0;
    this.log = []; this.narration = ''; this.reaction = null; this.choice = null; this.undoStack = []; this.seq = 0;
    this.phase = 'title';
    this.gen++;
    this.publish();
  }

  async begin(): Promise<void> {
    if (this.phase !== 'title') return;
    const gen = this.gen;
    this.phase = 'busy';
    this.publish();
    await this.play({ k: 'encounter_start', place: 'The Gilded Anchor', title: 'Ambush' });
    const o = this.run({ type: 'encounter:roll_initiative', rerollAll: true });
    const rolls = Object.entries((o.data?.rolls ?? {}) as Record<string, Any>).map(([id, r]) => ({ id, d20s: r.d20s as number[], kept: Math.max(...(r.d20s as number[])), bonus: r.bonus as number, total: r.total as number }));
    const order = this.enc.order.map((e: Any) => e.combatantId) as string[];
    this.addLog('Table', 'Initiative: ' + order.map((id) => `${this.short(id)} ${rolls.find((r) => r.id === id)?.total ?? ''}`).join(' · '));
    this.publish();
    await this.play({ k: 'initiative', rolls, order });
    if (gen !== this.gen) return;
    this.startOfTurnBookkeeping(this.activeId()!);
    await this.loop(gen);
  }

  restart(): void { this.boot(); }

  private startOfTurnBookkeeping(id: string): void {
    this.aux.foeReaction[id] = false;
    this.aux.foeDodging[id] = false;
    this.aux.aggro[id] = this.aux.aggro[id] ?? {};
    if (this.isPc(id)) this.cc(id, 'newTurn');
    // Booming Blade ends at the start of the caster's next turn
    for (const [t, by] of Object.entries(this.aux.booming)) if (by === id) delete this.aux.booming[t];
    if (id === HERO) { this.aux.attackedThisTurn = []; this.aux.moveLeft = this.comb(HERO).speed.walk; this.aux.dashed = false; this.aux.aimed = false; }
  }

  private async loop(gen: number): Promise<void> {
    for (;;) {
      if (gen !== this.gen) return;
      if (await this.checkEnd()) return;
      const id = this.activeId();
      if (!id) return;
      if (!this.alive(id)) { await this.advance(); continue; }
      if (id === HERO) { await this.heroTurnStart(); return; }
      await this.play({ k: 'turn_start', id, isHero: false, round: this.enc.round });
      this.publish();
      await this.aiTurn(id);
      if (gen !== this.gen) return;
      if (await this.checkEnd()) return;
      await this.advance();
    }
  }

  private async advance(): Promise<void> {
    const prev = this.activeId();
    const prevRound = this.enc.round;
    if (prev) await this.play({ k: 'turn_end', id: prev });
    const o = this.run({ type: 'encounter:advance_turn' });
    const ev = (o.events ?? []).find((e: Any) => e.kind === 'combat:turn_advanced');
    if (ev) {
      for (const n of ev.publicExpiredEffectNames ?? ev.expiredEffectNames ?? []) this.addLog('Table', `${n} ends.`);
      for (const r of ev.rechargeRolls ?? []) {
        if (r.recharged) this.addLog(this.short(r.combatantId), `${r.actionName} is ready again.`);
      }
    }
    const id = this.activeId();
    if (this.enc.round !== prevRound) {
      this.aux.stats.rounds = this.enc.round;
      await this.play({ k: 'round_start', round: this.enc.round });
    }
    if (id) this.startOfTurnBookkeeping(id);
  }

  private async heroTurnStart(): Promise<void> {
    this.undoStack = [];
    if (this.down(HERO)) {
      this.phase = 'deathsave';
      this.say('You are down. Roll to hold on.');
      this.publish();
      return;
    }
    this.publish();
    await this.play({ k: 'turn_start', id: HERO, isHero: true, round: this.enc.round });
    this.nar('you.turn', {});
    this.phase = 'player';
    this.publish();
  }

  private async checkEnd(): Promise<boolean> {
    if (this.phase === 'victory' || this.phase === 'defeat') return true;
    if (this.foes().length === 0) {
      this.phase = 'victory';
      this.reaction = null; this.choice = null;
      this.nar('victory', {});
      this.addLog('Table', 'The fight is over. The Gilded Anchor is yours.', 'crit');
      this.publish();
      await this.play({ k: 'victory' });
      return true;
    }
    const standing = this.ids('party').filter((id) => this.up(id));
    if (standing.length === 0) {
      this.phase = 'defeat';
      this.say('The room goes dark.');
      this.publish();
      await this.play({ k: 'defeat' });
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------ undo
  private snapshot(): void {
    this.undoStack.push({ camp: this.camp, aux: clone(this.aux), logLen: this.log.length, narration: this.narration, seq: this.seq });
    if (this.undoStack.length > 20) this.undoStack.shift();
  }
  async undo(): Promise<void> {
    if (this.phase !== 'player' || !this.undoStack.length) return;
    const s = this.undoStack.pop()!;
    this.camp = s.camp; this.aux = s.aux; this.log.length = s.logLen; this.narration = s.narration; this.seq = s.seq;
    this.addLog('Table', 'Undone. The table takes that back.');
    this.publish();
    await this.play({ k: 'undo', toSeq: s.seq });
  }

  // ------------------------------------------------------------ small helpers
  private actorLabels(id: string): Labels {
    const c = this.comb(id);
    return { actorKind: c?.kind, actorSize: c?.size };
  }
  private noteAc(targetId: string, total: number, hit: boolean, crit: boolean, nat1: boolean): void {
    const c = this.comb(targetId);
    if (!c || c.visibility?.acVisible || this.side(targetId) === 'party') return;
    if (crit || nat1) return;
    if (hit) this.aux.acHi[targetId] = Math.min(this.aux.acHi[targetId] ?? 99, total);
    else this.aux.acLo[targetId] = Math.max(this.aux.acLo[targetId] ?? 0, total + 1);
  }
  private async maybeLearnAc(targetId: string): Promise<void> {
    const lo = this.aux.acLo[targetId], hi = this.aux.acHi[targetId];
    const c = this.comb(targetId);
    if (!c || c.visibility?.acVisible) return;
    if (lo != null && hi != null && lo >= hi) {
      this.run({ type: 'encounter:set_visibility', combatantId: targetId, visibility: { acVisible: true } });
      this.addLog('Table', `You have the measure of ${this.short(targetId)}: AC ${this.ac(targetId)}.`);
      await this.play({ k: 'learn', id: targetId, fact: `AC ${this.ac(targetId)}` });
    }
  }
  private async reveal(id: string, stage: 1 | 2, why: string): Promise<void> {
    const cur = this.aux.reveal[id] ?? 2;
    if (cur >= stage) return;
    this.aux.reveal[id] = stage;
    if (stage >= 1) this.run({ type: 'encounter:set_visibility', combatantId: id, visibility: { hpVisibility: 'bloodied' } });
    this.publish();
    await this.play({ k: 'reveal', id, stage, why });
  }
  private bumpAggro(foe: string, by: string | null, dmg: number): void {
    if (!by || this.side(foe) !== 'hostile') return;
    const a = (this.aux.aggro[foe] = this.aux.aggro[foe] ?? {});
    a[by] = (a[by] ?? 0) + dmg;
  }

  /** Runs after any damage: knock-outs, deaths, concentration saves the engine queued. */
  private async afterDamage(targetId: string, byId: string | null, labels: Labels, wasAlive: boolean, wasUp: boolean): Promise<void> {
    if (wasAlive && this.dead(targetId)) {
      if (this.side(targetId) === 'hostile') {
        if (byId) { this.aux.notches[byId] = (this.aux.notches[byId] ?? 0) + 1; }
        this.aux.stats.kills.push(this.short(targetId));
        delete this.aux.booming[targetId];
        this.nar('kill', { T: this.short(targetId) });
        this.addLog(this.labelName(byId ?? ''), `${this.short(targetId)} is out of the fight.`, 'crit');
      } else this.addLog('Table', `${this.short(targetId)} is dead.`, 'bad');
      this.publish();
      await this.play({ k: 'death', id: targetId, byId, labels, seq: ++this.seq });
    } else if (wasUp && this.down(targetId)) {
      this.addLog('Table', `${this.labelName(targetId)} ${targetId === HERO ? 'are' : 'is'} down.`, 'bad');
      this.publish();
      await this.play({ k: 'down', id: targetId });
    }
    await this.resolveConcentration();
  }

  private async resolveConcentration(): Promise<void> {
    const open = (this.camp.pendingPrompts as Any[]).filter((p) => p.status === 'open' && p.kind === 'concentration_save');
    for (const p of open) {
      const who = p.combatantId as string;
      if (!this.up(who)) { this.run({ type: 'prompt:dismiss', promptId: p.id }); continue; }
      const hadEffect = (this.enc.timedEffects as Any[]).filter((e) => e.sourceId === who && e.concentration).map((e) => e.name);
      const o = this.run({ type: 'prompt:respond', promptId: p.id, responderHeroId: who, action: 'roll' });
      if (!o.ok) { this.run({ type: 'prompt:dismiss', promptId: p.id }); continue; }
      const resp = (this.camp.pendingPrompts as Any[]).find((x) => x.id === p.id)?.responses?.slice(-1)[0];
      const still = this.comb(who)?.concentration != null;
      const d20s: number[] = resp?.d20s ?? [];
      const total: number = resp?.rollTotal ?? 0;
      await this.play({
        k: 'd20', who, purpose: 'save', label: `Concentration · ${p.spellName}`, d20s: d20s.length ? d20s : [Math.max(1, total)], kept: d20s.length ? Math.max(...d20s) : total, mode: d20s.length > 1 ? 'advantage' : 'normal',
        bonus: total - (d20s.length ? Math.max(...d20s) : total), extra: 0, total, versus: p.dc, versusLabel: `DC ${p.dc}`, outcome: still ? 'pass' : 'fail', hero: who === HERO, targetId: null, labels: { tags: ['concentration'] }, knownVersus: true,
      });
      this.addLog(this.labelName(who), `${still ? 'holds' : 'loses'} ${p.spellName} (${total} against DC ${p.dc}).`, still ? 'info' : 'bad');
      if (!still) {
        for (const n of hadEffect) this.addLog('Table', `${n} ends.`);
        this.publish();
        await this.play({ k: 'condition', targetId: who, id: 'concentration', on: false, label: `${p.spellName} ends` });
      }
    }
  }

  // ------------------------------------------------------------ monster and ally attacks through the engine
  private damagePartsFromBreakdown(bd: Any[] | undefined, fallbackType: DamageType, total: number): DamagePart[] {
    if (!bd || !bd.length) return [{ type: fallbackType, amount: total, dice: [], label: '' }];
    return bd.map((b) => {
      const m = /(\d+)d(\d+)/.exec(b.formula);
      const sides = m ? Number(m[2]) : 6;
      return { type: b.damageType as DamageType, amount: b.total, label: b.formula, dice: [{ sides, rolls: b.rolls ?? [], label: b.formula, type: b.damageType }] };
    });
  }

  /** One attack by anyone the referee controls. Returns true when it dealt damage. */
  async engineAttack(attackerId: string, targetId: string, actionId: string, opts: { mode?: string; bless?: boolean; reaction?: boolean } = {}): Promise<boolean> {
    const atk = this.comb(attackerId), tgt = this.comb(targetId);
    if (!atk || !tgt || !this.up(attackerId) || !this.alive(targetId)) return false;
    const action = [...atk.actions, ...atk.bonusActions, ...atk.reactions].find((a: Any) => a.id === actionId) ?? atk.actions.find((a: Any) => a.kind !== 'multiattack' && a.kind !== 'utility');
    if (!action) return false;
    const delivery = action.kind === 'melee' ? 'melee' : action.kind === 'spell' ? 'spell-attack' : 'ranged';
    const labels: Labels = {
      ...this.actorLabels(attackerId), damageType: action.damage?.[0]?.damageType, delivery, actionId: action.id, actionName: action.name,
      targetSize: tgt.size, targetCondition: tgt.conditions, school: SPELL_SCHOOL[String(action.id).replace(/^atk-/, '')], weapon: [action.isMagical ? 'magical' : ''].filter(Boolean),
      tags: [String(action.id)],
    };
    await this.play({ k: 'windup', actorId: attackerId, targetId, labels });

    const cmd: Any = { type: 'combat:resolve_attack', attackerId, targetId, actionId: action.id, pauseForReactions: true };
    // what the engine does not know from the statblock text: restrained attackers, Pack Tactics, Help
    let adv = false, dis = false;
    if (this.hasCondition(attackerId, 'restrained') || this.hasCondition(attackerId, 'prone')) dis = true;
    if (delivery !== 'melee' && this.engaged(attackerId).length) dis = true;
    if ((atk.traits ?? []).some((t: Any) => t.id === 'pack-tactics') && this.engaged(targetId).some((o) => o !== attackerId)) adv = true;
    if (this.side(attackerId) === 'party' && this.aux.helped[targetId]) { adv = true; delete this.aux.helped[targetId]; }
    if (this.aux.foeDodging[targetId]) dis = true;
    if (opts.mode === 'advantage') adv = true;
    if (opts.mode === 'disadvantage') dis = true;
    if (adv && !dis) cmd.mode = 'advantage';
    if (dis && !adv) cmd.mode = 'disadvantage';
    let blessRoll = 0;
    if (this.aux.blessed.includes(attackerId) && this.comb(HERO)?.concentration?.spellId === 'bless') {
      blessRoll = this.rollDie(4);
      cmd.toHitBonus = (action.toHit?.total ?? 0) + blessRoll;
    }
    const wasAlive = this.alive(targetId), wasUp = this.up(targetId);
    const hpBefore = tgt.hp + tgt.tempHp;
    const o = this.run(cmd);
    if (!o.ok) { this.addLog('Table', o.error ?? 'That did not work.'); return false; }
    const ev: Any = o.events.find((e: Any) => e.kind === 'combat:attack');
    if (!ev) return false;
    const targetAc = ev.targetAc ?? this.ac(targetId);
    const knownVersus = this.side(targetId) === 'party' || !!this.comb(targetId).visibility?.acVisible;
    const outcome = ev.isCrit ? 'crit' : ev.isNat1 ? 'nat1' : ev.isHit ? 'hit' : 'miss';
    await this.play({
      k: 'd20', who: attackerId, purpose: 'attack', label: action.name, d20s: ev.d20s, kept: ev.keptD20,
      mode: ev.rollMode === 'disadvantage' ? 'disadvantage' : ev.rollMode === 'normal' ? 'normal' : 'advantage',
      bonus: ev.toHitBonus - blessRoll, extra: blessRoll, total: ev.attackTotal, versus: targetAc, versusLabel: `AC ${targetAc}`, outcome, hero: false, targetId, labels, knownVersus,
    });
    if (this.side(attackerId) === 'party') { this.noteAc(targetId, ev.attackTotal, ev.isHit, ev.isCrit, ev.isNat1); }
    const A = this.short(attackerId), T = targetId === HERO ? 'you' : this.short(targetId), w = String(action.name).toLowerCase();

    if (!ev.isHit) {
      const why = ev.isNat1 ? 'nat1' : 'ac';
      this.nar(ev.isNat1 ? 'nat1' : delivery === 'melee' ? 'miss.melee' : 'miss.ranged', { A, T, w });
      this.addLog(A, `${action.name} misses ${T}.`, 'miss', `${ev.d20s.join(', ')} → ${ev.attackTotal}${knownVersus ? ` against AC ${targetAc}` : ''}`);
      await this.play({ k: 'miss', actorId: attackerId, targetId, why, margin: targetAc - ev.attackTotal, labels });
      if (this.side(attackerId) === 'party') await this.maybeLearnAc(targetId);
      return false;
    }

    let total = ev.damagePopped as number;
    let halved = false;
    let reactedMiss = false;
    if (ev.promptId) {
      const res = await this.handleIncomingPrompt(ev.promptId, attackerId, targetId, ev, action, labels);
      total = res.damage; halved = res.halved; reactedMiss = res.miss;
      if (res.done) { await this.afterDamage(targetId, attackerId, labels, wasAlive, wasUp); return res.damage > 0; }
    }
    if (reactedMiss) return false;
    const now = this.comb(targetId);
    const lost = Math.max(0, hpBefore - (now.hp + now.tempHp));
    const parts = this.damagePartsFromBreakdown(ev.damageBreakdown, ev.damageType, ev.damagePopped);
    const raw = parts.reduce((n, p) => n + p.amount, 0);
    this.reportDamage(attackerId, targetId, action.name, parts, lost, ev.isCrit, labels, { d20: `${ev.d20s.join(', ')} → ${ev.attackTotal}${knownVersus ? ` against AC ${targetAc}` : ''}` });
    this.nar(ev.isCrit ? 'crit' : delivery === 'melee' ? 'hit.melee' : 'hit.ranged', { A, T, w });
    this.publish();
    await this.play({
      k: 'damage', targetId, actorId: attackerId, parts, total: lost, crit: ev.isCrit, resisted: lost < raw && !halved, vulnerable: lost > raw, immune: lost === 0 && raw > 0, halved, sneak: false,
      frac: lost / Math.max(1, now.maxHp), dropped: this.down(targetId), killed: this.dead(targetId), labels, seq: ++this.seq,
    });
    if (this.side(attackerId) === 'party') await this.maybeLearnAc(targetId);
    await this.afterDamage(targetId, attackerId, labels, wasAlive, wasUp);
    return lost > 0;
  }

  private reportDamage(byId: string | null, targetId: string, what: string, parts: DamagePart[], lost: number, crit: boolean, labels: Labels, extra: { d20?: string } = {}): void {
    const T = targetId === HERO ? 'you' : this.short(targetId);
    const types = [...new Set(parts.map((p) => p.type))].join(' + ');
    const who = byId ? this.labelName(byId) : 'Table';
    this.addLog(who, `${what} ${crit ? 'crits' : 'hits'} ${T} for ${lost} ${types}.`, crit ? 'crit' : 'hit', [extra.d20, parts.map((p) => `${p.label || p.type} ${p.dice.map((d) => `[${d.rolls.join('+')}]`).join('')} = ${p.amount}`).join(' · ')].filter(Boolean).join(' · '));
    if (this.side(targetId) === 'hostile') { this.aux.stats.dealt += lost; this.bumpAggro(targetId, byId, lost); }
    if (targetId === HERO) this.aux.stats.taken += lost;
    if (crit && byId === HERO) this.aux.stats.crits += 1;
    void labels;
  }

  /** A hit is waiting on reactions. Asks the player or decides for the allies, then resolves it in the engine. */
  private async handleIncomingPrompt(promptId: string, attackerId: string, targetId: string, ev: Any, action: Any, labels: Labels): Promise<{ damage: number; halved: boolean; miss: boolean; done: boolean }> {
    const prompt: Any = (this.camp.pendingPrompts as Any[]).find((p) => p.id === promptId);
    if (!prompt) return { damage: ev.damagePopped, halved: false, miss: false, done: false };
    const eligible: Any[] = (prompt.eligibleReactions as Any[]).filter((r) => r.eligible && this.up(r.combatantId));
    let pick: { who: string; reactionId: string } | null = null;

    if (targetId === HERO && this.up(HERO)) {
      const mine = eligible.filter((r) => r.combatantId === HERO);
      const theirs = eligible.filter((r) => r.combatantId !== HERO && r.reactionId !== 'silvery-barbs' && r.reactionId !== 'counterspell');
      if (mine.length || theirs.length) {
        const options: ReactionOption[] = [...mine, ...theirs].map((r) => this.reactionOption(r));
        const ac = this.ac(HERO);
        const types = ev.damageType as string;
        const rp: ReactionPrompt = {
          title: `${this.short(attackerId)}'s ${String(action.name).toLowerCase()} ${ev.isCrit ? 'crits' : 'hits'} you`,
          line: `${ev.attackTotal} against your AC ${ac} · ${prompt.pendingDamage} ${types} on its way`,
          attackerId, targetId, options, timerMs: 14000,
        };
        this.reaction = rp; this.phase = 'reaction'; this.publish();
        const answer = await this.dir.askReaction(rp);
        this.reaction = null; this.phase = 'busy';
        const chosen = [...mine, ...theirs].find((r) => `${r.combatantId}:${r.reactionId}` === answer);
        if (chosen) pick = { who: chosen.combatantId, reactionId: chosen.reactionId };
      }
    } else {
      // the allies decide for themselves
      const own = eligible.filter((r) => r.combatantId === targetId);
      const shield = own.find((r) => r.reactionId === 'shield' && /MISS/i.test(r.verdict));
      const helper = eligible.find((r) => r.combatantId !== targetId && r.combatantId !== HERO && (r.reactionId === 'protection' || r.reactionId === 'sentinel'));
      if (shield) pick = { who: targetId, reactionId: 'shield' };
      else if (helper && this.rng() < 0.75) pick = { who: helper.combatantId, reactionId: helper.reactionId };
      else {
        const dodge = own.find((r) => r.reactionId === 'uncanny-dodge');
        if (dodge) pick = { who: targetId, reactionId: 'uncanny-dodge' };
      }
    }

    const hpBefore = this.comb(targetId).hp + this.comb(targetId).tempHp;
    let o: Any;
    if (pick) {
      o = this.run({ type: 'prompt:respond', promptId, responderHeroId: pick.who, action: 'reaction', reactionId: pick.reactionId });
      if (!o.ok) { this.addLog('Table', o.error ?? 'That reaction is not available.'); pick = null; }
    }
    if (!pick) {
      const responder = this.isPc(targetId) ? targetId : (prompt.targetHeroIds?.[0] ?? HERO);
      o = this.run({ type: 'prompt:respond', promptId, responderHeroId: responder, action: 'pass' });
      if (!o.ok) this.run({ type: 'prompt:dismiss', promptId });
    }
    const now = this.comb(targetId);
    const lost = Math.max(0, hpBefore - (now.hp + now.tempHp));
    const resolved: Any = (o?.events ?? []).find((e: Any) => e.kind === 'prompt:resolved');
    const verdict: string = resolved?.verdict ?? '';
    if (!pick) return { damage: lost, halved: false, miss: false, done: false };

    const name = eligible.find((r) => r.combatantId === pick!.who && r.reactionId === pick!.reactionId)?.reactionName ?? pick.reactionId;
    this.addLog(this.labelName(pick.who), `${name}: ${this.plainVerdict(verdict)}`, 'info');
    this.publish();
    await this.play({ k: 'reaction_used', who: pick.who, reactionId: pick.reactionId, name, verdict: this.plainVerdict(verdict), targetId, attackerId });

    // a counter-attack rides inside the response (Sentinel)
    const nested: Any = (o.events as Any[]).find((e) => e.kind === 'combat:attack');
    if (nested) {
      const nlabels: Labels = { ...this.actorLabels(nested.attackerId), damageType: nested.damageType, delivery: 'melee', actionName: nested.attackName, tags: ['sentinel'] };
      await this.play({ k: 'windup', actorId: nested.attackerId, targetId: nested.targetId, labels: nlabels });
      await this.play({ k: 'd20', who: nested.attackerId, purpose: 'attack', label: nested.attackName, d20s: nested.d20s, kept: nested.keptD20, mode: 'normal', bonus: nested.toHitBonus, extra: 0, total: nested.attackTotal, versus: nested.targetAc ?? null, versusLabel: '', outcome: nested.isCrit ? 'crit' : nested.isHit ? 'hit' : 'miss', hero: false, targetId: nested.targetId, labels: nlabels, knownVersus: false });
      if (nested.isHit) {
        const parts = this.damagePartsFromBreakdown(nested.damageBreakdown, nested.damageType, nested.damagePopped);
        this.reportDamage(nested.attackerId, nested.targetId, nested.attackName, parts, nested.damagePopped, nested.isCrit, nlabels);
        const t = this.comb(nested.targetId);
        this.publish();
        await this.play({ k: 'damage', targetId: nested.targetId, actorId: nested.attackerId, parts, total: nested.damagePopped, crit: nested.isCrit, resisted: false, vulnerable: false, immune: false, halved: false, sneak: false, frac: nested.damagePopped / Math.max(1, t.maxHp), dropped: false, killed: this.dead(nested.targetId), labels: nlabels, seq: ++this.seq });
        if (this.dead(nested.targetId)) await this.afterDamage(nested.targetId, nested.attackerId, nlabels, true, true);
      } else await this.play({ k: 'miss', actorId: nested.attackerId, targetId: nested.targetId, why: 'ac', margin: 1, labels: nlabels });
    }

    if (lost <= 0) {
      const why = pick.reactionId === 'shield' ? 'shield' : 'dodge';
      if (pick.reactionId === 'shield') this.nar('shield', { T: targetId === HERO ? 'you' : this.short(targetId) });
      await this.play({ k: 'miss', actorId: attackerId, targetId, why, margin: 0, labels });
      return { damage: 0, halved: false, miss: true, done: true };
    }
    const halved = pick.reactionId === 'uncanny-dodge';
    if (halved) this.nar('uncanny', { T: targetId === HERO ? 'You' : this.short(targetId) });
    const parts = this.damagePartsFromBreakdown(ev.damageBreakdown, ev.damageType, ev.damagePopped);
    this.reportDamage(attackerId, targetId, action.name, parts, lost, ev.isCrit, labels);
    this.publish();
    await this.play({ k: 'damage', targetId, actorId: attackerId, parts, total: lost, crit: ev.isCrit, resisted: !halved && lost < ev.damagePopped, vulnerable: false, immune: false, halved, sneak: false, frac: lost / Math.max(1, now.maxHp), dropped: this.down(targetId), killed: this.dead(targetId), labels, seq: ++this.seq });
    return { damage: lost, halved, miss: false, done: true };
  }

  private plainVerdict(v: string): string {
    let t = String(v).replace(/\s*·\s*/g, '. ').replace(/->/g, 'to').replace(/\bAC (\d+) vs next attacks/i, 'AC $1 until your next turn')
      .toLowerCase().replace(/(^|\. )([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\bac\b/gi, 'AC').replace(/\bhp\b/gi, 'HP').replace(/\bvs\b/g, 'against');
    // the engine writes full names; lower-casing flattened them, so put short names back
    for (const id of Object.keys(this.enc.combatants)) {
      const full = this.name(id).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp(full + "(’s|'s)?", 'gi'), (_m, poss) => (id === HERO ? (poss ? 'your' : 'you') : this.short(id) + (poss ? '’s' : '')));
    }
    return t.replace(/(^|\. )([a-z])/g, (_, a, b) => a + b.toUpperCase());
  }

  private reactionOption(r: Any): ReactionOption {
    const who = r.combatantId === HERO ? '' : `${this.short(r.combatantId)}: `;
    const art: Record<string, string> = { 'shield': 'shield', 'uncanny-dodge': 'uncanny', 'absorb-elements': 'absorb', 'protection': 'dodge', 'sentinel': 'opportunity', 'silvery-barbs': 'mindsliver', 'deflect-missiles': 'dodge' };
    const big: Record<string, string> = { 'shield': '+5 AC', 'uncanny-dodge': '½', 'absorb-elements': 'Resist', 'protection': 'Reroll', 'sentinel': 'Strike' };
    const cost: Record<string, string> = { 'shield': 'Reaction · 1 charge from the ring or a slot', 'absorb-elements': 'Reaction · 1 charge from the ring or a slot' };
    return {
      id: `${r.combatantId}:${r.reactionId}`, name: who + r.reactionName, art: art[r.reactionId] ?? 'shield', big: big[r.reactionId] ?? '', note: this.plainVerdict(r.verdict),
      verdict: r.summary ?? '', enabled: true, cost: cost[r.reactionId] ?? 'Reaction',
    };
  }

  // ------------------------------------------------------------ saves forced on a creature
  async forceSave(targetId: string, ability: string, dc: number, label: string, labels: Labels): Promise<{ passed: boolean; total: number }> {
    let extra = 0;
    if (this.aux.sliver[targetId]) { extra = this.rollDie(4); delete this.aux.sliver[targetId]; }
    const o = this.run({ type: 'combat:resolve_check', combatantId: targetId, checkKind: 'save', ability, dc: dc + extra });
    const ev: Any = (o.events ?? []).find((e: Any) => e.kind === 'combat:check');
    const passed = !!(o.data?.passed ?? ev?.passed);
    const total = (ev?.total ?? 0) - extra;
    await this.play({
      k: 'd20', who: targetId, purpose: 'save', label, d20s: ev?.d20s ?? [10], kept: ev?.keptD20 ?? 10, mode: ev?.rollMode === 'advantage' ? 'advantage' : ev?.rollMode === 'disadvantage' ? 'disadvantage' : 'normal',
      bonus: ev?.bonus ?? 0, extra: -extra, total, versus: dc, versusLabel: `DC ${dc}`, outcome: passed ? 'pass' : 'fail', hero: targetId === HERO, targetId, labels, knownVersus: true,
    });
    this.addLog(this.labelName(targetId), `${ability} save ${passed ? 'made' : 'failed'} (${total} against DC ${dc}${extra ? `, −${extra} from Mind Sliver` : ''}).`, passed ? 'info' : 'hit');
    return { passed, total };
  }

  /** Applies damage that is not an attack roll (saves, riders, splashes). */
  async applyDamage(targetId: string, byId: string | null, parts: DamagePart[], labels: Labels, what: string, opts: { crit?: boolean; sneak?: boolean; melee?: boolean } = {}): Promise<number> {
    const t0 = this.comb(targetId);
    if (!t0 || !this.alive(targetId)) return 0;
    const wasAlive = this.alive(targetId), wasUp = this.up(targetId);
    const before = t0.hp + t0.tempHp;
    const groups = new Map<DamageType, number>();
    for (const p of parts) groups.set(p.type, (groups.get(p.type) ?? 0) + p.amount);
    for (const [type, amount] of groups) {
      if (amount <= 0) continue;
      this.run({ type: 'combatant:mutate', combatantId: targetId, damage: { amount, damageType: type, isMagical: true, isCrit: !!opts.crit, isMeleeWithin5ft: !!opts.melee } });
    }
    const t = this.comb(targetId);
    const lost = Math.max(0, before - (t.hp + t.tempHp));
    const raw = parts.reduce((n, p) => n + p.amount, 0);
    this.reportDamage(byId, targetId, what, parts, lost, !!opts.crit, labels);
    this.publish();
    await this.play({
      k: 'damage', targetId, actorId: byId, parts, total: lost, crit: !!opts.crit, resisted: lost < raw && lost > 0, vulnerable: lost > raw, immune: lost === 0 && raw > 0, halved: false, sneak: !!opts.sneak,
      frac: lost / Math.max(1, t.maxHp), dropped: this.down(targetId), killed: this.dead(targetId), labels, seq: ++this.seq,
    });
    if (this.side(targetId) === 'hostile' && lost > 0 && (this.aux.reveal[targetId] ?? 2) < 2) await this.reveal(targetId, 2, 'struck');
    await this.afterDamage(targetId, byId, labels, wasAlive, wasUp);
    return lost;
  }

  // ------------------------------------------------------------ movement
  /** Steps into melee with a target in the same zone. */
  async engage(moverId: string, targetId: string, quiet = false): Promise<boolean> {
    if (this.zoneOf(moverId) !== this.zoneOf(targetId)) return false;
    if (this.engaged(moverId).includes(targetId)) return true;
    const o = this.run({ type: 'spatial:move_combatant', move: { kind: 'engage', combatantId: moverId, targetCombatantId: targetId } });
    if (!o.ok) return false;
    if (moverId === HERO) this.run({ type: 'spatial:move_combatant', move: { kind: 'set_cover', combatantId: HERO, cover: 'none' } });
    if (!quiet) await this.play({ k: 'move', who: moverId, fromZone: this.zoneOf(moverId), toZone: this.zoneOf(moverId), how: 'engage', targetId });
    return true;
  }

  /** Leaves melee. Without Disengage, everyone left behind may strike. Returns false when the mover was stopped. */
  async breakAway(moverId: string, opts: { disengage?: boolean } = {}): Promise<boolean> {
    const leaving = this.engaged(moverId);
    let stopped = false;
    if (!opts.disengage) {
      for (const foe of leaving) {
        if (!this.up(moverId)) break;
        // Fancy Footwork: no opportunity attack from someone the swashbuckler attacked this turn
        if (moverId === HERO && this.aux.attackedThisTurn.includes(foe)) continue;
        if (this.isPc(foe)) {
          if (this.comb(foe).economy.reactionUsed) continue;
          if (foe === HERO) { if (await this.heroOpportunity(moverId)) stopped = stopped || false; continue; }
          const act = this.comb(foe).actions.find((a: Any) => a.kind === 'melee');
          if (!act) continue;
          this.addLog(this.short(foe), `takes an opportunity attack at ${this.short(moverId)}.`);
          const hit = await this.engineAttack(foe, moverId, act.id, { reaction: true });
          this.cc(foe, 'toggleEconomy', { slot: 'reaction' });
          if (hit && this.comb(foe).hasSentinel) { stopped = true; this.addLog(this.short(foe), `Sentinel: ${this.short(moverId)} stops where it stands.`); }
        } else {
          if (this.aux.foeReaction[foe]) continue;
          const act = this.comb(foe).actions.find((a: Any) => a.kind === 'melee');
          if (!act) continue;
          this.aux.foeReaction[foe] = true;
          this.addLog(this.short(foe), `takes an opportunity attack at ${this.labelName(moverId).toLowerCase()}.`);
          await this.engineAttack(foe, moverId, act.id, { reaction: true });
        }
        if (stopped) break;
      }
    }
    if (stopped || !this.up(moverId)) return false;
    this.run({ type: 'spatial:move_combatant', move: { kind: 'disengage', combatantId: moverId } });
    // Booming Blade: moving on its own sets it off
    if (this.aux.booming[moverId]) await this.triggerBooming(moverId);
    return this.up(moverId);
  }

  private async triggerBooming(moverId: string): Promise<void> {
    const by = this.aux.booming[moverId];
    delete this.aux.booming[moverId];
    if (!by || !this.camp.party[by]) return;
    const fu: Any = (C as Any).rollFollowUp(this.camp.party[by], 'booming-blade-move', this.rng);
    const dice: DicePart[] = (fu.rolls as Any[]).map((r) => ({ sides: r.sides, rolls: r.rolls, label: 'thunder', type: 'thunder' as DamageType }));
    this.say(`${this.short(moverId)} moves and the blade's thunder goes off.`);
    await this.applyDamage(moverId, by, [{ type: 'thunder', amount: fu.total, dice, label: 'Booming Blade' }], { damageType: 'thunder', delivery: 'spell-attack', spellId: 'booming-blade', school: 'evocation', tags: ['booming-blade-move'] }, 'Booming Blade');
  }

  async moveZone(moverId: string, zoneId: string, how: 'walk' | 'fly' | 'teleport' | 'stairs', opts: { disengage?: boolean } = {}): Promise<boolean> {
    const from = this.zoneOf(moverId);
    if (from === zoneId) return true;
    if (how !== 'teleport') { const ok = await this.breakAway(moverId, opts); if (!ok) return false; }
    else if (this.aux.booming[moverId]) { /* teleporting is still moving on its own, but only willingly walking sets it off */ }
    const o = this.run({ type: 'spatial:move_combatant', move: { kind: 'move_to_zone', combatantId: moverId, zoneId, override: true } });
    if (!o.ok) { this.addLog('Table', o.error ?? 'No way through.'); return false; }
    if (moverId === HERO) this.run({ type: 'spatial:move_combatant', move: { kind: 'set_cover', combatantId: HERO, cover: 'none' } });
    this.addLog(this.labelName(moverId), `${moverId === HERO ? 'move' : 'moves'} to the ${ZONE_NAMES[zoneId]?.name.toLowerCase() ?? 'next room'}.`);
    this.publish();
    await this.play({ k: 'move', who: moverId, fromZone: from, toZone: zoneId, how, targetId: null });
    return true;
  }

  // ------------------------------------------------------------ the allies and the foes take their turns
  private async aiTurn(id: string): Promise<void> {
    if (this.down(id)) { await this.aiDeathSave(id); return; }
    if (!this.up(id)) return;
    if (this.side(id) === 'party') await this.allyTurn(id); else await this.foeTurn(id);
  }

  private async aiDeathSave(id: string): Promise<void> {
    const o = this.run({ type: 'combat:resolve_check', combatantId: id, checkKind: 'death_save' });
    const ev: Any = (o.events ?? []).find((e: Any) => e.kind === 'combat:check');
    const d20 = ev?.keptD20 ?? 10;
    const c = this.comb(id);
    const verdict = c.hp > 0 ? 'back up' : c.deathSaves.dead ? 'dead' : c.deathSaves.stable ? 'stable' : d20 >= 10 ? 'holding on' : 'slipping';
    this.addLog(this.short(id), `death save: ${d20} (${verdict}).`, d20 >= 10 ? 'info' : 'bad');
    this.publish();
    await this.play({ k: 'death_save', id, d20, verdict });
  }

  private pickFoeFor(id: string, prefer?: (f: string) => number): string | null {
    const zone = this.zoneOf(id);
    const here = this.foes().filter((f) => this.zoneOf(f) === zone);
    const pool = this.engaged(id).length ? this.engaged(id) : here;
    if (!pool.length) return null;
    const score = (f: string) => (prefer ? prefer(f) : 0) + (this.engaged(id).includes(f) ? 2 : 0) - this.comb(f).hp / 200;
    return [...pool].sort((a, b) => score(b) - score(a))[0];
  }

  private async allyTurn(id: string): Promise<void> {
    const me = this.comb(id);
    // an ally on the floor comes first: tip a potion into them
    const fallen = this.ids('party').find((p) => p !== id && this.down(p) && this.zoneOf(p) === this.zoneOf(id));
    const potion = (this.camp.party[id]?.items as Any[] | undefined)?.find((i) => /potion of healing/i.test(i.name) && (i.qty ?? 0) > 0);
    if (fallen && potion) {
      const roll = (C as Any).rollDiceFormula('2d4+2', this.rng);
      await this.play({ k: 'windup', actorId: id, targetId: fallen, labels: { delivery: 'self', itemId: 'potion-of-healing', tags: ['potion', 'heal'] } });
      this.cc(id, 'setItemQty', { id: potion.id, qty: Math.max(0, (potion.qty ?? 1) - 1) });
      this.run({ type: 'combatant:mutate', combatantId: fallen, heal: roll.total });
      this.addLog(this.short(id), `tips a healing potion into ${this.labelName(fallen).toLowerCase()}: ${roll.total} back.`, 'heal');
      this.say(`${this.short(id)} gets a potion into ${fallen === HERO ? 'you' : this.short(fallen)}.`);
      this.publish();
      await this.play({ k: 'heal', targetId: fallen, actorId: id, amount: roll.total, dice: [{ sides: 4, rolls: roll.rolls, label: '2d4+2' }], revived: true, labels: { itemId: 'potion-of-healing', tags: ['potion', 'heal'] } });
      return;
    }
    if (id === GARRICK) {
      let target = this.pickFoeFor(id);
      if (!target) return;
      if (!this.engaged(id).includes(target)) await this.engage(id, target);
      const swing = me.actions.find((a: Any) => a.kind === 'melee');
      for (let i = 0; i < 2; i++) {          // Extra Attack
        if (!this.alive(target!)) { target = this.pickFoeFor(id); if (!target) break; if (!this.engaged(id).includes(target)) await this.engage(id, target); }
        await this.engineAttack(id, target!, swing.id);
      }
      return;
    }
    // the bladesinger keeps her distance and throws fire
    const seen = this.foes().filter((f) => (this.aux.reveal[f] ?? 2) >= 1);
    if (!seen.length) return;
    const close = this.engaged(id);
    const far = seen.filter((f) => this.zoneOf(f) !== this.zoneOf(id));
    const target = close[0] ?? (far.length && this.rng() < 0.6 ? far[0] : [...seen].sort((a, b) => this.comb(a).hp - this.comb(b).hp)[0]);
    const bolt = me.actions.find((a: Any) => a.id === 'atk-fire-bolt');
    const sliver = me.actions.find((a: Any) => a.id === 'atk-mind-sliver');
    const blade = me.actions.find((a: Any) => a.id === 'atk-rapier');
    if (close.length && blade) { await this.engineAttack(id, close[0], blade.id); return; }
    if (sliver && this.rng() < 0.3) {
      const labels: Labels = { ...this.actorLabels(id), damageType: 'psychic', delivery: 'save', spellId: 'mind-sliver', school: 'enchantment', actionName: 'Mind Sliver', tags: ['mind-sliver'] };
      await this.play({ k: 'windup', actorId: id, targetId: target, labels });
      const s = await this.forceSave(target, sliver.save.ability, sliver.save.dc, 'Mind Sliver', labels);
      if (!s.passed) {
        const roll = (C as Any).rollDiceFormula(sliver.damage[0].formula, this.rng);
        this.aux.sliver[target] = true;
        await this.applyDamage(target, id, [{ type: 'psychic', amount: roll.total, dice: [{ sides: 6, rolls: roll.rolls, label: sliver.damage[0].formula }], label: 'Mind Sliver' }], labels, 'Mind Sliver');
      } else { this.nar('save.pass', { T: this.short(target) }); await this.play({ k: 'miss', actorId: id, targetId: target, why: 'ac', margin: 0, labels }); }
      return;
    }
    if (bolt) await this.engineAttack(id, target, bolt.id);
  }

  private chooseVictim(id: string, pool: string[]): string {
    const ag = this.aux.aggro[id] ?? {};
    const weight = (p: string) => 1 + (ag[p] ?? 0) / 6 + (this.comb(p).concentration ? 0.8 : 0) + (p === HERO ? 0.6 : 0);
    const total = pool.reduce((n, p) => n + weight(p), 0);
    let r = this.rng() * total;
    for (const p of pool) { r -= weight(p); if (r <= 0) return p; }
    return pool[0];
  }

  private async foeTurn(id: string): Promise<void> {
    const me = this.comb(id);
    const zone = this.zoneOf(id);
    const partyHere = this.allies().filter((p) => this.zoneOf(p) === zone);
    const partyAll = this.allies();
    if (!partyAll.length) return;

    // ---- the hexer: fire from above, and it does not like company
    if (id === this.cast.goblin) {
      if (this.engaged(id).length) {
        const to = zone === BALCONY ? FLOOR : BALCONY;
        this.addLog(this.short(id), 'slips away (Nimble Escape).');
        await this.moveZone(id, to, 'stairs', { disengage: true });
        this.run({ type: 'spatial:move_combatant', move: { kind: 'set_cover', combatantId: id, cover: to === BALCONY ? 'half' : 'none' } });
      }
      const target = this.chooseVictim(id, partyAll);
      await this.reveal(id, 1, 'acted');
      const useRay = this.aux.rayUses > 0 && this.rng() < 0.4;
      if (useRay) {
        this.aux.rayUses -= 1;
        this.addLog(this.short(id), 'casts Scorching Ray: three rays.');
        for (let i = 0; i < 3; i++) {
          const t = this.up(target) ? target : this.allies()[0];
          if (!t) break;
          await this.engineAttack(id, t, 'scorching-ray');
        }
      } else await this.engineAttack(id, target, 'fire-bolt');
      this.aux.aggro[id] = {};
      return;
    }

    // ---- held by the web: tear free or fight badly
    if (this.hasCondition(id, 'restrained')) {
      const web = (this.enc.timedEffects as Any[]).find((e) => e.targetId === id && e.condition === 'restrained');
      const caster = web?.sourceId ? this.comb(web.sourceId) : null;
      const dc = caster?.spellcasting?.saveDc?.total ?? 13;
      if (!this.engaged(id).length || this.rng() < 0.45) {
        const labels: Labels = { ...this.actorLabels(id), tags: ['web', 'break-free'] };
        await this.play({ k: 'windup', actorId: id, targetId: null, labels });
        const o = this.run({ type: 'combat:resolve_check', combatantId: id, checkKind: 'ability', ability: 'STR', dc });
        const ev: Any = (o.events ?? []).find((e: Any) => e.kind === 'combat:check');
        const passed = !!(o.data?.passed ?? ev?.passed);
        await this.play({ k: 'd20', who: id, purpose: 'check', label: 'Strength · break the web', d20s: ev?.d20s ?? [10], kept: ev?.keptD20 ?? 10, mode: 'normal', bonus: ev?.bonus ?? 0, extra: 0, total: ev?.total ?? 10, versus: dc, versusLabel: `DC ${dc}`, outcome: passed ? 'pass' : 'fail', hero: false, targetId: null, labels, knownVersus: true });
        if (passed && web) {
          this.run({ type: 'encounter:remove_timed_effect', effectId: web.id });
          this.nar('web.break', { A: this.short(id) });
          this.addLog(this.short(id), `tears free of the web (${ev?.total} against DC ${dc}).`, 'bad');
          this.publish();
          await this.play({ k: 'condition', targetId: id, id: 'restrained', on: false, label: 'Free of the web' });
        } else { this.nar('web.hold', { A: this.short(id) }); this.addLog(this.short(id), `strains at the web and stays stuck (${ev?.total} against DC ${dc}).`); }
        this.aux.aggro[id] = {};
        return;
      }
    }

    // ---- pick someone to hurt
    let pool = this.engaged(id);
    if (!pool.length) {
      if (!partyHere.length) {
        // nobody here: go to them
        const dest = this.zoneOf(this.chooseVictim(id, partyAll));
        await this.moveZone(id, dest, 'stairs');
        if (!this.up(id)) return;
      }
      const here = this.allies().filter((p) => this.zoneOf(p) === this.zoneOf(id));
      if (!here.length) return;
      const v = this.chooseVictim(id, here);
      await this.engage(id, v);
      pool = this.engaged(id);
    } else if (id === this.cast.captain && this.enc.round >= 2 && this.rng() < 0.22) {
      // the captain breaks off and goes for whoever has hurt him most, or the one holding a spell
      const others = partyHere.filter((p) => !pool.includes(p));
      if (others.length) {
        const v = this.chooseVictim(id, others);
        this.say(`${this.short(id)} breaks off and goes for ${v === HERO ? 'you' : this.short(v)}.`);
        const got = await this.breakAway(id);
        if (!this.up(id)) return;
        if (got) { await this.engage(id, v); pool = this.engaged(id); }
        else pool = this.engaged(id);
      }
    }
    if (!pool.length) return;

    // ---- the captain's flask
    const flask = me.actions.find((a: Any) => a.id === 'flash-flask');
    if (flask && flask.recharge?.ready !== false && this.enc.round >= 2 && partyHere.length >= 2 && this.rng() < 0.4) {
      await this.flashFlask(id, flask, partyHere);
      this.aux.aggro[id] = {};
      return;
    }

    const multi = me.actions.find((a: Any) => a.kind === 'multiattack');
    const seq: { actionId: string; count: number }[] = multi?.multiattack?.sequence ?? [{ actionId: me.actions.find((a: Any) => a.kind === 'melee')?.id, count: 1 }];
    let victim = this.chooseVictim(id, pool);
    for (const step of seq) {
      for (let i = 0; i < step.count; i++) {
        if (!this.up(id)) return;
        if (!this.up(victim)) { const rest = this.engaged(id); if (!rest.length) return; victim = this.chooseVictim(id, rest); }
        await this.engineAttack(id, victim, step.actionId);
      }
    }
    this.aux.aggro[id] = {};
  }

  private async flashFlask(id: string, flask: Any, targets: string[]): Promise<void> {
    const labels: Labels = { ...this.actorLabels(id), damageType: 'fire', delivery: 'area', actionId: flask.id, actionName: flask.name, tags: ['flask', 'area'] };
    this.addLog(this.short(id), `hurls an alchemist's flask.`, 'bad');
    this.say(`${this.short(id)} hurls a flask. Fire blooms across the floor.`);
    await this.play({ k: 'windup', actorId: id, targetId: targets[0], labels });
    const roll = (C as Any).rollDiceFormula(flask.damage[0].formula, this.rng);
    this.run({ type: 'combatant:mutate', combatantId: id, spendRecharge: flask.id });
    for (const t of targets.slice(0, 3)) {
      if (!this.up(t)) continue;
      const s = await this.forceSave(t, flask.save.ability, flask.save.dc, 'Flash-flask', labels);
      const amount = s.passed ? Math.floor(roll.total / 2) : roll.total;
      await this.applyDamage(t, id, [{ type: 'fire', amount, dice: [{ sides: 6, rolls: roll.rolls, label: flask.damage[0].formula }], label: s.passed ? 'Flash-flask (half)' : 'Flash-flask' }], labels, 'The flask');
    }
  }

  /** The hero's own opportunity attack, offered when a foe leaves his reach. */
  private async heroOpportunity(moverId: string): Promise<boolean> {
    if (!this.up(HERO) || this.comb(HERO).economy.reactionUsed) return false;
    const rp: ReactionPrompt = {
      title: `${this.short(moverId)} turns away from you`,
      line: 'An opening. War Caster lets you answer with Booming Blade.',
      attackerId: moverId, targetId: moverId, timerMs: 12000,
      options: [{ id: 'oa', name: 'Opportunity Attack', art: 'opportunity', big: `+${C.derive(this.hero()).attacks.find((a: Any) => a.id === 'atk-oa')?.toHit?.total ?? 8}`, note: 'Booming Blade as he goes. If it lands and he keeps moving, the thunder goes off.', verdict: '', enabled: true, cost: 'Reaction' }],
    };
    this.reaction = rp; this.phase = 'reaction'; this.publish();
    const answer = await this.dir.askReaction(rp);
    this.reaction = null; this.phase = 'busy';
    if (answer !== 'oa') { this.publish(); return false; }
    this.cc(HERO, 'reactionAttack', { attackId: 'atk-oa' });
    const hit = await this.heroStrike('atk-oa', moverId, { reaction: true });
    return hit;
  }

  // ------------------------------------------------------------ the hero's attacks, through the character roll engine
  /** A copy of the hero set up against one target, so the engine's own roll planner sees the right situation. */
  heroAgainst(targetId: string | null, attackId: string | null): { hero: Any; notes: { adv: string[]; dis: string[] } } {
    const base = this.hero();
    const states: string[] = [];
    const notes = { adv: [] as string[], dis: [] as string[] };
    let mode: string = 'normal';
    const row = attackId ? C.derive(base).attacks.find((a: Any) => a.id === attackId) as Any : null;
    const ranged = row?.kind === 'ranged';
    if (targetId && this.comb(targetId)) {
      const t = this.comb(targetId);
      const helpless = ['restrained', 'paralyzed', 'stunned', 'unconscious', 'blinded'].find((c) => t.conditions.includes(c));
      if (helpless) { states.push('target-adv'); notes.adv.push(`${this.short(targetId)} is ${helpless}`); }
      if (t.conditions.includes('prone')) states.push(ranged ? 'target-prone-far' : 'target-prone-near');
      const friend = (this.place(targetId).engagedWith as string[]).find((o) => o !== HERO && this.up(o) && this.side(o) === 'party');
      if (friend) states.push('ally-5ft');
      const crowd = this.engaged(HERO).filter((o) => o !== targetId);
      if (crowd.length) states.push('crowded-melee');
      if (this.aux.foeDodging[targetId]) { mode = 'disadv'; notes.dis.push(`${this.short(targetId)} is dodging`); }
    }
    if (ranged && this.engaged(HERO).length) { mode = 'disadv'; notes.dis.push('a foe is within 5 ft'); }
    const hero = { ...base, combat: { ...base.combat, targetStates: states, rollMode: mode } };
    return { hero, notes };
  }

  /** Makes one attack roll for the hero. Returns true on a hit. */
  async heroStrike(attackId: string, targetId: string, opts: { reaction?: boolean } = {}): Promise<boolean> {
    const row0: Any = C.derive(this.hero()).attacks.find((a: Any) => a.id === attackId);
    if (!row0 || !this.alive(targetId)) return false;
    const row: Any = { ...row0, name: ATTACK_CARDS[attackId]?.name ?? row0.name };
    const melee = row.kind === 'melee';
    const { hero: staged } = this.heroAgainst(targetId, attackId);
    const plan: Any = (C as Any).planRoll(staged, { kind: 'attack', attackId });
    const terms0: Any = (C as Any).planDamage(staged, attackId, {});
    const types: DamageType[] = [...new Set((terms0.terms as Any[]).map((t) => t.damageType).filter(Boolean))] as DamageType[];
    const spellId = attackId === 'atk-bb' || attackId === 'atk-oa' ? 'booming-blade' : attackId === 'atk-gfb' ? 'green-flame-blade' : undefined;
    const labels: Labels = {
      actorKind: 'pc', actorSize: 'medium', damageType: (types.find((t) => t !== 'piercing') ?? types[0] ?? 'piercing'), delivery: melee ? 'melee' : 'ranged', cost: opts.reaction ? 'reaction' : 'action',
      actionId: attackId, actionName: row.name, spellId, school: spellId ? 'evocation' : undefined, weapon: ['finesse', 'magical'], targetSize: this.comb(targetId).size, targetCondition: this.comb(targetId).conditions, tags: [attackId, ...types],
    };
    await this.play({ k: 'windup', actorId: HERO, targetId, labels });
    let cur: Any = (C as Any).rollD20(plan, this.rng);
    const first = cur;
    const ac = this.ac(targetId);
    const known = !!this.comb(targetId).visibility?.acVisible;
    const hitOf = (r: Any) => r.critical || (!r.natural1 && r.total >= ac);
    const outcomeOf = (r: Any) => (r.critical ? 'crit' : r.natural1 ? 'nat1' : hitOf(r) ? 'hit' : 'miss');
    const extra = (cur.extra as Any[]).reduce((n, e) => n + e.total, 0);
    if (cur.natural20) this.aux.stats.nat20Die = true;
    if (cur.natural1) this.aux.stats.nat20Die = false;
    await this.play({
      k: 'd20', who: HERO, purpose: 'attack', label: row.name, d20s: cur.d20s, kept: cur.kept, mode: plan.mode === 'advantage' ? 'advantage' : plan.mode === 'disadvantage' ? 'disadvantage' : 'normal',
      bonus: plan.bonus.total, extra, total: cur.total, versus: ac, versusLabel: known ? `AC ${ac}` : 'AC ?', outcome: outcomeOf(cur) as Any, hero: true, targetId, labels, knownVersus: known,
    });
    const boosted: Any[] = [];
    // a miss can still be turned: Lucky, Favored by the Gods
    for (let guard = 0; guard < 3 && !hitOf(cur); guard++) {
      const pools = C.derive(this.hero()).resources as Any[];
      const lucky = pools.find((p) => p.id === 'lucky');
      const favored = pools.find((p) => p.id === 'favored-by-the-gods');
      const options: ChoicePrompt['options'] = [];
      if (cur.canLucky && lucky && lucky.cur > 0) options.push({ id: 'lucky', label: 'Lucky', note: `Roll one more d20 and pick. ${lucky.cur} of ${lucky.max} left.`, tone: 'good' });
      if (cur.canFavored && favored && favored.cur > 0) options.push({ id: 'favored', label: 'Favored by the Gods', note: 'Add 2d4 to this roll. Once per short rest.', tone: 'good' });
      if (!options.length) break;
      options.push({ id: 'keep', label: 'Let it miss', note: 'Save them for later.', tone: 'plain' });
      const cp: ChoicePrompt = { kind: 'boost', title: cur.natural1 ? 'A natural 1' : known ? `Missed by ${ac - cur.total}` : 'A miss', line: `${cur.total}${known ? ` against AC ${ac}` : ''}. Turn it?`, options };
      this.choice = cp; this.phase = 'choice'; this.publish();
      const ans = await this.dir.askChoice(cp);
      this.choice = null; this.phase = 'busy';
      if (ans === 'lucky') {
        try { cur = (C as Any).applyLucky(cur, this.hero(), this.rng); } catch { break; }
        boosted.push(cur);
        const rolls = cur.boosts.slice(-1)[0]?.rolls ?? [];
        await this.play({ k: 'boost', who: HERO, kind: 'lucky', rolls, total: cur.total, outcome: outcomeOf(cur) === 'nat1' ? 'miss' : (outcomeOf(cur) as Any), label: 'Lucky' });
        this.cc(HERO, 'commitRoll', { roll: cur });
      } else if (ans === 'favored') {
        try { cur = (C as Any).applyFavored(cur, this.rng); } catch { break; }
        boosted.push(cur);
        const rolls = cur.boosts.slice(-1)[0]?.rolls ?? [];
        await this.play({ k: 'boost', who: HERO, kind: 'favored', rolls, total: cur.total, outcome: outcomeOf(cur) === 'nat1' ? 'miss' : (outcomeOf(cur) as Any), label: 'Favored by the Gods' });
        this.cc(HERO, 'commitRoll', { roll: cur });
      } else break;
      this.publish();
    }
    let hit = hitOf(cur);
    this.noteAc(targetId, cur.total, hit, cur.critical, cur.natural1);
    if (!this.aux.attackedThisTurn.includes(targetId)) this.aux.attackedThisTurn.push(targetId);

    // the captain's Parry: +2 AC against one melee attack that would hit
    const t = this.comb(targetId);
    const parry = (t.reactions as Any[]).find((r) => r.id === 'parry');
    if (hit && !cur.critical && melee && parry && !this.aux.foeReaction[targetId] && cur.total < ac + 2 && this.up(targetId) && !this.hasCondition(targetId, 'restrained')) {
      this.aux.foeReaction[targetId] = true;
      hit = false;
      this.cc(HERO, 'commitRoll', { roll: first });
      this.nar('parry', { T: this.short(targetId) });
      this.addLog(this.short(targetId), `Parry: +2 AC turns your ${cur.total} aside.`, 'miss');
      this.publish();
      await this.play({ k: 'reaction_used', who: targetId, reactionId: 'parry', name: 'Parry', verdict: 'Turns the blade aside', targetId, attackerId: HERO });
      await this.play({ k: 'miss', actorId: HERO, targetId, why: 'parry', margin: ac + 2 - cur.total, labels });
      await this.maybeLearnAc(targetId);
      return false;
    }

    if (!hit) {
      this.cc(HERO, 'commitRoll', { roll: first });
      const T = this.short(targetId), w = String(row.name).replace(/^\+1 /, '').replace(/^Booming Blade$/, 'blade').replace(/^Green-Flame Blade$/, 'burning blade').toLowerCase();
      this.nar(cur.natural1 ? 'nat1' : melee ? 'miss.melee' : 'miss.ranged', { A: 'Your', T, w }).replace(/^Your's/, 'Your');
      this.say(this.narration.replace(/^Your's/, 'Your'));
      this.addLog('You', `${row.name} misses ${T}.`, 'miss', `${cur.detail} = ${cur.total}${known ? ` against AC ${ac}` : ''}`);
      this.publish();
      await this.play({ k: 'miss', actorId: HERO, targetId, why: cur.natural1 ? 'nat1' : 'ac', margin: ac - cur.total, labels });
      await this.maybeLearnAc(targetId);
      return false;
    }

    // damage, planned by the engine against the roll that hit (it decides Sneak Attack and the crit)
    const { hero: staged2 } = this.heroAgainst(targetId, attackId);
    const dp: Any = (C as Any).planDamage(staged2, attackId, { afterRoll: cur });
    const dr: Any = (C as Any).rollDamage(dp, this.rng);
    const parts: DamagePart[] = [];
    (dp.terms as Any[]).forEach((term, i) => {
      const r = dr.rolls[i];
      const type: DamageType = (term.damageType ?? 'piercing') as DamageType;
      const flat = i === Math.max(0, dp.flatAfter - 1) ? dp.flat.total : 0;
      if (!r || (!r.rolls.length && !flat)) return;
      const label = term.label === 'SA' ? 'Sneak Attack' : term.label === 'P' ? row.name : /BB/.test(term.label) ? 'Booming Blade' : /GF|Fire/.test(term.label) ? 'Green flame' : term.label;
      parts.push({ type, amount: r.total + flat, label, dice: [{ sides: r.sides, rolls: r.rolls, label: term.label, type }] });
    });
    const sneak = !!dp.sneakAttack?.eligible && (dp.terms as Any[]).some((x) => x.label === 'SA');
    this.cc(HERO, 'commitRoll', { roll: first, damage: dr });
    const T = this.short(targetId), w = String(row.name).replace(/^\+1 /, '').replace(/^Booming Blade$/, 'blade').replace(/^Green-Flame Blade$/, 'burning blade').toLowerCase();
    this.say(narrate(cur.critical ? 'crit' : melee ? 'hit.melee' : 'hit.ranged', { A: 'Your', T, w }, this.rng).replace(/^Your's/, 'Your').replace(/^Your could/, 'You could').replace(/^Your lands the/, 'You land the'));
    this.addLog('You', `${row.name}: ${cur.total}${known ? ` against AC ${ac}` : ''}.`, cur.critical ? 'crit' : 'hit', cur.detail);
    await this.applyDamage(targetId, HERO, parts, labels, row.name, { crit: cur.critical, sneak, melee });
    await this.maybeLearnAc(targetId);

    // riders
    if ((attackId === 'atk-bb' || attackId === 'atk-oa') && this.alive(targetId)) {
      this.aux.booming[targetId] = HERO;
      await this.play({ k: 'condition', targetId, id: 'booming', on: true, label: 'Wrapped in thunder' });
    }
    if (attackId === 'atk-gfb') {
      const second = this.foes().filter((f) => f !== targetId && this.zoneOf(f) === this.zoneOf(targetId) && (this.engaged(HERO).includes(f) || (this.place(f).engagedWith as string[]).some((o) => (this.place(targetId).engagedWith as string[]).includes(o))))[0];
      if (second) {
        const fu: Any = (C as Any).rollFollowUp(this.hero(), 'green-flame-splash', this.rng);
        const dice: DicePart[] = (fu.rolls as Any[]).map((r) => ({ sides: r.sides, rolls: r.rolls, label: 'fire', type: 'fire' as DamageType }));
        this.say(`Green fire leaps to ${this.short(second)}.`);
        await this.applyDamage(second, HERO, [{ type: 'fire', amount: fu.total, dice, label: 'Green flame leap' }], { ...labels, damageType: 'fire', delivery: 'spell-attack', tags: ['green-flame-splash', 'fire'] }, 'Green flame');
      }
    }
    return true;
  }

  // ------------------------------------------------------------ player input
  private guard(): boolean { return this.phase === 'player'; }
  private async after(): Promise<void> {
    if (await this.checkEnd()) return;
    if (this.down(HERO) || !this.up(HERO)) { await this.endTurn(true); return; }
    this.phase = 'player';
    this.publish();
    await this.play({ k: 'idle' });
  }

  async playCard(cardId: string, targetId?: string | null, option?: string | null): Promise<void> {
    if (!this.guard()) return;
    const card = buildCards(this).find((c) => c.id === cardId);
    if (!card || !card.enabled) return;
    if (card.needsTarget) { if (!targetId || !card.targets[targetId]?.legal) return; }
    this.snapshot();
    this.phase = 'busy'; this.publish();
    const gen = this.gen;
    try { await this.resolveCard(cardId, targetId ?? null, option ?? null); }
    catch (e: Any) { this.addLog('Table', `That did not work: ${String(e?.message ?? e)}`, 'bad'); }
    if (gen !== this.gen) return;
    await this.after();
  }

  private spendMove(ft: number): void { this.aux.moveLeft = Math.max(0, this.aux.moveLeft - ft); }

  private async resolveCard(cardId: string, targetId: string | null, option: string | null): Promise<void> {
    const [kind, ...restParts] = cardId.split(':');
    const key = restParts.join(':');
    if (kind === 'atk') {
      const row: Any = C.derive(this.hero()).attacks.find((a: Any) => a.id === key);
      if (!row || !targetId) return;
      if (row.kind === 'melee') {
        if (this.zoneOf(HERO) !== this.zoneOf(targetId)) return;
        if (!this.engaged(HERO).includes(targetId)) { this.spendMove(15); await this.engage(HERO, targetId); }
      }
      if (row.kind === 'save') { await this.heroSaveSpell(key, targetId); return; }
      await this.heroStrike(key, targetId);
      return;
    }
    if (kind === 'feat') {
      if (key === 'cunning-action') {
        const pick = option ?? 'Dash';
        this.cc(HERO, 'useFeature', { featureId: 'cunning-action', option: pick });
        await this.play({ k: 'feature', who: HERO, name: `Cunning Action: ${pick}`, text: '', labels: { featureId: 'cunning-action', cost: 'bonus', tags: [pick.toLowerCase(), 'rogue'] } });
        if (pick === 'Dash') { this.aux.moveLeft += this.comb(HERO).speed.walk; this.aux.dashed = true; this.say('You find another burst of speed.'); this.addLog('You', 'Cunning Action: Dash. 30 ft more this turn.'); }
        if (pick === 'Disengage') { this.run({ type: 'spatial:move_combatant', move: { kind: 'disengage', combatantId: HERO } }); this.say('You slip out of reach. Nobody gets a swing at you.'); this.addLog('You', 'Cunning Action: Disengage. You step out of melee safely.'); await this.play({ k: 'move', who: HERO, fromZone: this.zoneOf(HERO), toZone: this.zoneOf(HERO), how: 'disengage', targetId: null }); }
        if (pick === 'Hide') await this.heroHide();
        return;
      }
      if (key === 'steady-aim') {
        this.cc(HERO, 'useFeature', { featureId: 'steady-aim' });
        this.aux.aimed = true; this.aux.moveLeft = 0;
        this.say('You take a breath and line it up.');
        this.addLog('You', 'Steady Aim: advantage on your next attack. No moving this turn.');
        await this.play({ k: 'feature', who: HERO, name: 'Steady Aim', text: 'Advantage on your next attack', labels: { featureId: 'steady-aim', cost: 'bonus', tags: ['aim', 'rogue'] } });
        return;
      }
      if (key === 'second-wind') {
        const before = this.comb(HERO).hp;
        const o = this.cc(HERO, 'secondWind');
        const got = this.comb(HERO).hp - before;
        const m = /\[(\d+)\]/.exec(o.summary ?? '');
        this.say('You steady your breathing.');
        this.addLog('You', `Second Wind: ${got} hit points back.`, 'heal', o.summary);
        this.publish();
        await this.play({ k: 'heal', targetId: HERO, actorId: HERO, amount: got, dice: [{ sides: 10, rolls: m ? [Number(m[1])] : [], label: '1d10+1' }], revived: false, labels: { featureId: 'second-wind', cost: 'bonus', tags: ['heal', 'fighter'] } });
        return;
      }
      if (key === 'raven-queen') {
        const dest = option && /balcony/i.test(option) && !/stay/i.test(option) ? BALCONY : option && /floor/i.test(option) && !/stay/i.test(option) ? FLOOR : null;
        const o = this.cc(HERO, 'ravenQueenStep');
        if (!o.ok) { this.addLog('Table', o.error ?? 'No teleports left.'); return; }
        await this.play({ k: 'feature', who: HERO, name: 'Blessing of the Raven Queen', text: 'Resistance to all damage until your next turn', labels: { featureId: 'blessing-of-the-raven-queen', cost: 'bonus', tags: ['teleport', 'shadow'] } });
        this.run({ type: 'spatial:move_combatant', move: { kind: 'disengage', combatantId: HERO } });
        if (dest) await this.moveZone(HERO, dest, 'teleport');
        else await this.play({ k: 'move', who: HERO, fromZone: this.zoneOf(HERO), toZone: this.zoneOf(HERO), how: 'teleport', targetId: null });
        this.say('You step through shadow. Until your next turn, everything hurts half as much.');
        this.addLog('You', 'Blessing of the Raven Queen: a 30 ft step through shadow, and resistance to all damage until your next turn.');
        return;
      }
    }
    if (kind === 'act') {
      if (key === 'dash') { this.cc(HERO, 'toggleEconomy', { slot: 'action' }); this.aux.moveLeft += this.comb(HERO).speed.walk; this.aux.dashed = true; this.say('You run.'); this.addLog('You', 'Dash: 30 ft more this turn.'); await this.play({ k: 'feature', who: HERO, name: 'Dash', text: '', labels: { cost: 'action', tags: ['dash'] } }); return; }
      if (key === 'disengage') { this.cc(HERO, 'toggleEconomy', { slot: 'action' }); this.run({ type: 'spatial:move_combatant', move: { kind: 'disengage', combatantId: HERO } }); this.say('You back out of the press, guard up.'); this.addLog('You', 'Disengage: you step out of melee safely.'); await this.play({ k: 'move', who: HERO, fromZone: this.zoneOf(HERO), toZone: this.zoneOf(HERO), how: 'disengage', targetId: null }); return; }
      if (key === 'dodge') { this.cc(HERO, 'toggleEconomy', { slot: 'action' }); if (!this.comb(HERO).dodging) this.cc(HERO, 'toggleSelfState', { id: 'dodging' }); this.say('You give ground and watch every blade.'); this.addLog('You', 'Dodge: attacks against you have disadvantage until your next turn.'); await this.play({ k: 'feature', who: HERO, name: 'Dodge', text: 'Attacks against you have disadvantage', labels: { cost: 'action', tags: ['dodge'] } }); return; }
      if (key === 'hide') { this.cc(HERO, 'toggleEconomy', { slot: 'action' }); await this.heroHide(); return; }
      if (key === 'help' && targetId) { this.cc(HERO, 'toggleEconomy', { slot: 'action' }); this.aux.helped[targetId] = true; this.say(`You call the opening on ${this.short(targetId)}.`); this.addLog('You', `Help: the next ally to attack ${this.short(targetId)} has advantage.`); await this.play({ k: 'feature', who: HERO, name: 'Help', text: `Advantage for the next ally against ${this.short(targetId)}`, labels: { cost: 'action', tags: ['help'] } }); return; }
    }
    if (kind === 'spell') {
      if (key === 'bless') {
        const o = this.cc(HERO, 'castSpell', { spell: 'bless', source: { kind: 'auto' } });
        if (!o.ok) { this.addLog('Table', o.error ?? 'No way to cast that now.'); return; }
        this.cc(HERO, 'toggleEconomy', { slot: 'action' });
        this.aux.blessed = this.allies().filter((p) => this.zoneOf(p) === this.zoneOf(HERO)).slice(0, 3);
        this.say('A quiet word, and the three of you stand a little surer.');
        this.addLog('You', `Bless: +1d4 on attacks and saves for ${this.aux.blessed.map((p) => this.labelName(p).toLowerCase()).join(', ')}. You are concentrating.`, 'info', o.summary);
        this.publish();
        await this.play({ k: 'feature', who: HERO, name: 'Bless', text: '+1d4 to attacks and saves', labels: { spellId: 'bless', school: 'enchantment', cost: 'action', tags: ['bless', 'buff'] } });
        return;
      }
      if (key === 'guidance') {
        const o = this.cc(HERO, 'castSpell', { spell: 'guidance', source: { kind: 'auto' } });
        if (!o.ok) { this.addLog('Table', o.error ?? 'No way to cast that now.'); return; }
        this.cc(HERO, 'toggleEconomy', { slot: 'action' });
        this.say('A thread of gold settles on your shoulder.');
        this.addLog('You', 'Guidance: +1d4 on your next ability check. You are concentrating.', 'info', o.summary);
        this.publish();
        await this.play({ k: 'feature', who: HERO, name: 'Guidance', text: '+1d4 on your next ability check', labels: { spellId: 'guidance', school: 'divination', cost: 'action', tags: ['guidance', 'buff'] } });
        return;
      }
    }
    if (kind === 'item') {
      const item: Any = (this.hero().items as Any[]).find((i) => i.id === key);
      if (!item) return;
      const who = targetId && targetId !== HERO ? targetId : HERO;
      const use = (item.effects as Any[]).find((e) => e.type === 'consumable')?.use;
      await this.play({ k: 'windup', actorId: HERO, targetId: who, labels: { itemId: key, delivery: 'self', cost: 'action', tags: ['potion', use?.kind ?? 'item'] } });
      if (who === HERO) {
        const before = this.comb(HERO).hp;
        const o = this.cc(HERO, 'useItem', { itemId: key });
        if (!o.ok) { this.addLog('Table', o.error ?? 'That cannot be used now.'); return; }
        this.cc(HERO, 'toggleEconomy', { slot: 'action' });
        const got = this.comb(HERO).hp - before;
        const rolls = (/\[([\d+]+)\]/.exec(o.summary ?? '')?.[1] ?? '').split('+').filter(Boolean).map(Number);
        if (use?.kind === 'heal') {
          this.say('You pull the cork with your teeth and drink.');
          this.addLog('You', `${item.name}: ${got} hit points back.`, 'heal', o.summary);
          this.publish();
          await this.play({ k: 'heal', targetId: HERO, actorId: HERO, amount: got, dice: [{ sides: 4, rolls, label: item.note ?? '' }], revived: false, labels: { itemId: key, tags: ['potion', 'heal'] } });
        } else {
          this.say(`You use the ${String(item.name).toLowerCase()}.`);
          this.addLog('You', `${item.name}: ${item.note ?? 'used'}.`, 'info', o.summary);
          this.publish();
          await this.play({ k: 'feature', who: HERO, name: item.name, text: item.note ?? '', labels: { itemId: key, cost: 'action', tags: ['potion', 'buff'] } });
        }
      } else {
        const dice = use?.dice?.[0] ?? { count: 2, sides: 4 };
        const roll = (C as Any).rollDiceFormula(`${dice.count}d${dice.sides}+${use?.flat ?? 2}`, this.rng);
        this.cc(HERO, 'setItemQty', { id: key, qty: Math.max(0, (item.qty ?? 1) - 1) });
        this.cc(HERO, 'toggleEconomy', { slot: 'action' });
        const wasDown = this.down(who);
        this.run({ type: 'combatant:mutate', combatantId: who, heal: roll.total });
        this.say(`You get the potion into ${this.short(who)}.`);
        this.addLog('You', `${item.name} for ${this.short(who)}: ${roll.total} hit points back.`, 'heal');
        this.publish();
        await this.play({ k: 'heal', targetId: who, actorId: HERO, amount: roll.total, dice: [{ sides: dice.sides, rolls: roll.rolls, label: '' }], revived: wasDown, labels: { itemId: key, tags: ['potion', 'heal'] } });
      }
      return;
    }
    if (kind === 'move') {
      if (restParts[0] === 'zone') {
        const zoneId = restParts.slice(1).join(':');
        const fly = this.comb(HERO).speed.fly > 0;
        const cost = fly ? 15 : 30;
        if (this.aux.moveLeft < cost) { this.addLog('Table', 'Not enough movement left for that.'); return; }
        this.spendMove(cost);
        await this.moveZone(HERO, zoneId, fly ? 'fly' : 'stairs');
        this.say(zoneId === BALCONY ? 'You lift off the boards and land on the balcony.' : 'You drop back down to the tavern floor.');
        return;
      }
      if (restParts[0] === 'engage' && targetId) { this.spendMove(15); await this.engage(HERO, targetId); this.say(`You close with ${this.short(targetId)}.`); this.addLog('You', `step in on ${this.short(targetId)}.`); return; }
      if (restParts[0] === 'back') {
        this.spendMove(10);
        await this.breakAway(HERO);
        this.say('You step back out of the press.');
        this.addLog('You', 'step back out of melee.');
        await this.play({ k: 'move', who: HERO, fromZone: this.zoneOf(HERO), toZone: this.zoneOf(HERO), how: 'disengage', targetId: null });
        return;
      }
    }
  }

  private async heroHide(): Promise<void> {
    if (!this.comb(HERO).hidden) { if (!(this.hero().combat.selfStates as string[]).includes('hidden')) this.cc(HERO, 'toggleSelfState', { id: 'hidden' }); }
    const plan: Any = (C as Any).planRoll(this.hero(), { kind: 'skill', skill: 'stealth' });
    const res: Any = (C as Any).rollD20(plan, this.rng);
    const watchers = this.foes().filter((f) => this.zoneOf(f) === this.zoneOf(HERO));
    const best = Math.max(10, ...watchers.map((f) => this.comb(f).passives?.perception?.total ?? 10));
    const ok = res.total >= best && this.engaged(HERO).length === 0;
    await this.play({ k: 'd20', who: HERO, purpose: 'check', label: 'Stealth', d20s: res.d20s, kept: res.kept, mode: plan.mode === 'advantage' ? 'advantage' : plan.mode === 'disadvantage' ? 'disadvantage' : 'normal', bonus: plan.bonus.total, extra: 0, total: res.total, versus: best, versusLabel: `their Perception ${best}`, outcome: ok ? 'pass' : 'fail', hero: true, targetId: null, labels: { tags: ['stealth', 'hide'] }, knownVersus: true });
    if (!ok) {
      if ((this.hero().combat.selfStates as string[]).includes('hidden')) this.cc(HERO, 'toggleSelfState', { id: 'hidden' });
      this.say(this.engaged(HERO).length ? 'Nowhere to vanish with a blade in your face.' : 'They keep their eyes on you.');
      this.addLog('You', `Hide fails (${res.total} against ${best}${this.engaged(HERO).length ? ', and you are in melee' : ''}).`, 'miss');
    } else {
      this.say('You fold into the shadow behind a pillar.');
      this.addLog('You', `Hidden (${res.total} against ${best}). Your next attack has advantage.`, 'info');
      this.publish();
      await this.play({ k: 'condition', targetId: HERO, id: 'hidden', on: true, label: 'Hidden' });
    }
  }

  private async heroSaveSpell(attackId: string, targetId: string): Promise<void> {
    const row: Any = C.derive(this.hero()).attacks.find((a: Any) => a.id === attackId);
    const dp: Any = (C as Any).planDamage(this.hero(), attackId, {});
    if (dp.blockedBy) { this.addLog('Table', dp.blockedBy); return; }
    const dr: Any = (C as Any).rollDamage(dp, this.rng);
    const type: DamageType = ((dp.terms as Any[])[0]?.damageType ?? 'psychic') as DamageType;
    const labels: Labels = { actorKind: 'pc', damageType: type, delivery: 'save', cost: 'action', actionId: attackId, actionName: row.name, spellId: 'mind-sliver', school: 'enchantment', targetSize: this.comb(targetId).size, tags: [attackId, type] };
    await this.play({ k: 'windup', actorId: HERO, targetId, labels });
    this.cc(HERO, 'commitRoll', { damage: dr });
    if ((this.aux.reveal[targetId] ?? 2) < 1) await this.reveal(targetId, 1, 'targeted');
    const save = dp.save ?? { ability: 'INT', dc: row.saveDc ?? 14 };
    const s = await this.forceSave(targetId, save.ability, save.dc, 'Mind Sliver', labels);
    if (!this.aux.attackedThisTurn.includes(targetId)) this.aux.attackedThisTurn.push(targetId);
    if (s.passed) {
      this.nar('save.pass', { T: this.short(targetId) });
      await this.play({ k: 'miss', actorId: HERO, targetId, why: 'ac', margin: 0, labels });
      return;
    }
    const parts: DamagePart[] = (dp.terms as Any[]).map((term, i) => ({ type, amount: dr.rolls[i].total + (i === 0 ? dp.flat.total : 0), label: 'Mind Sliver', dice: [{ sides: dr.rolls[i].sides, rolls: dr.rolls[i].rolls, label: term.label, type }] }));
    this.nar('save.fail', { T: this.short(targetId) });
    this.aux.sliver[targetId] = true;
    await this.applyDamage(targetId, HERO, parts, labels, 'Mind Sliver');
  }

  async endTurn(forced = false): Promise<void> {
    if (!forced && !this.guard()) return;
    const gen = this.gen;
    this.phase = 'busy';
    this.undoStack = [];
    this.publish();
    await this.advance();
    await this.loop(gen);
  }

  /** The hero is down and it is his turn. */
  async rollDeathSave(): Promise<void> {
    if (this.phase !== 'deathsave') return;
    this.phase = 'busy'; this.publish();
    const plan: Any = (C as Any).planRoll(this.hero(), { kind: 'death-save' });
    const res: Any = (C as Any).rollD20(plan, this.rng);
    this.cc(HERO, 'commitRoll', { roll: res });
    const c = this.comb(HERO);
    const ds = this.hero().vitals.deathSaves;
    const revived = c.hp > 0;
    const verdict = revived ? 'You gasp and your eyes open.' : ds.failures >= 3 ? 'The dark closes over you.' : ds.successes >= 3 ? 'You are stable.' : res.total >= 10 ? 'You hold on.' : 'You slip a little further.';
    this.addLog('You', `Death save: ${res.total}. ${verdict}`, res.total >= 10 ? 'info' : 'bad');
    this.say(verdict);
    this.publish();
    await this.play({ k: 'death_save', id: HERO, d20: res.kept, verdict });
    if (revived) { await this.play({ k: 'heal', targetId: HERO, actorId: null, amount: 1, dice: [], revived: true, labels: { tags: ['death-save'] } }); this.phase = 'player'; this.publish(); return; }
    await this.endTurn(true);
  }

  /** A plain roll from the sheet: skill, ability check or save. It never changes the stage. */
  async rollCheck(kind: 'skill' | 'ability' | 'save', key: string): Promise<{ total: number; text: string } | null> {
    if (this.phase === 'title' || this.phase === 'boot') return null;
    const ctx: Any = kind === 'skill' ? { kind: 'skill', skill: key } : kind === 'save' ? { kind: 'save', ability: key } : { kind: 'ability', ability: key };
    let plan: Any, res: Any;
    try { plan = (C as Any).planRoll(this.hero(), ctx); res = (C as Any).rollD20(plan, this.rng); } catch (e: Any) { this.addLog('Table', String(e?.message ?? e)); return null; }
    this.cc(HERO, 'commitRoll', { roll: res });
    const extra = (res.extra as Any[]).reduce((n, e) => n + e.total, 0);
    this.addLog('You', `${plan.title}: ${res.total}.`, res.natural20 ? 'crit' : 'info', res.detail);
    this.publish();
    await this.play({ k: 'd20', who: HERO, purpose: kind === 'save' ? 'save' : 'check', label: plan.title, d20s: res.d20s, kept: res.kept, mode: plan.mode === 'advantage' ? 'advantage' : plan.mode === 'disadvantage' ? 'disadvantage' : 'normal', bonus: plan.bonus.total, extra, total: res.total, versus: null, versusLabel: '', outcome: 'none', hero: true, targetId: null, labels: { tags: ['check', key] }, knownVersus: false });
    return { total: res.total, text: `${plan.title}: ${res.total}` };
  }

  /**
   * "Say what you do". No DM is connected in this slice, so a small stand-in reads the
   * sentence, calls a fitting check, and says so in the log. With the AI DM connected,
   * this is the hook where it would call the roll instead.
   */
  async sayWhatYouDo(text: string): Promise<void> {
    const t = text.trim();
    if (!t || (this.phase !== 'player')) return;
    this.snapshot();
    this.phase = 'busy'; this.publish();
    this.addLog('You', `“${t}”`, 'say');
    const low = t.toLowerCase();
    const has = (...w: string[]) => w.some((x) => low.includes(x));
    const unseen = this.foes().filter((f) => (this.aux.reveal[f] ?? 2) < 2);
    const roll = async (skill: string) => {
      const plan: Any = (C as Any).planRoll(this.hero(), { kind: 'skill', skill });
      const res: Any = (C as Any).rollD20(plan, this.rng);
      this.cc(HERO, 'commitRoll', { roll: res });
      return { plan, res };
    };
    const show = async (label: string, plan: Any, res: Any, dc: number | null, pass: boolean | null) => this.play({ k: 'd20', who: HERO, purpose: 'check', label, d20s: res.d20s, kept: res.kept, mode: plan.mode === 'advantage' ? 'advantage' : plan.mode === 'disadvantage' ? 'disadvantage' : 'normal', bonus: plan.bonus.total, extra: (res.extra as Any[]).reduce((n: number, e: Any) => n + e.total, 0), total: res.total, versus: dc, versusLabel: dc ? `DC ${dc}` : '', outcome: pass == null ? 'none' : pass ? 'pass' : 'fail', hero: true, targetId: null, labels: { tags: ['check', 'say'] }, knownVersus: dc != null });

    if (has('look', 'search', 'spot', 'listen', 'watch', 'scan', 'who is', 'what is', 'where', 'balcony', 'stairs', 'up there', 'perce', 'notice', 'see ')) {
      const { plan, res } = await roll('perception');
      const dc = 14;
      const pass = res.total >= dc;
      await show('Perception', plan, res, dc, pass);
      if (pass && unseen.length) {
        const f = unseen[0];
        this.nar('reveal', { T: `a goblin with a lantern staff` });
        this.addLog('Table', `Stand-in ruling: Perception ${res.total} beats DC ${dc}. You make out ${this.name(f)}.`, 'info');
        await this.reveal(f, 2, 'spotted');
      } else if (pass) { this.say('Nothing you have not already seen.'); this.addLog('Table', `Stand-in ruling: Perception ${res.total}. Nothing new.`); }
      else { this.say('Too much smoke and shouting to be sure.'); this.addLog('Table', `Stand-in ruling: Perception ${res.total} against DC ${dc}. Nothing.`); }
    } else if (has('surrender', 'yield', 'give up', 'drop your', 'stand down', 'parley', 'talk', 'persuade', 'intimidat', 'threat', 'shout', 'yell', 'taunt', 'scare')) {
      const skill = has('intimidat', 'threat', 'shout', 'yell', 'taunt', 'scare', 'drop your') ? 'intimidation' : 'persuasion';
      const { plan, res } = await roll(skill);
      const left = this.foes();
      const last = left.length === 1 ? left[0] : null;
      const weak = last && this.comb(last).hp <= this.comb(last).maxHp * 0.3;
      const dc = weak ? 15 : 25;
      const pass = res.total >= dc;
      await show(skill === 'intimidation' ? 'Intimidation' : 'Persuasion', plan, res, dc, pass);
      if (pass && last) {
        this.aux.yielded.push(last);
        this.say(`${this.short(last)} lets the blade fall and raises both hands.`);
        this.addLog('Table', `Stand-in ruling: ${res.total} beats DC ${dc}. ${this.name(last)} is beaten, alone and hurt, and gives up.`, 'crit');
      } else {
        this.say(weak ? 'He spits blood and keeps his guard up.' : 'They are not in a listening mood. Not yet.');
        this.addLog('Table', `Stand-in ruling: ${res.total} against DC ${dc}. No effect. A lone, badly hurt foe is easier to talk down.`);
      }
    } else if (has('study', 'recall', 'know', 'arcana', 'weak', 'size up', 'measure', 'assess', 'insight', 'read ')) {
      const skill = has('arcana', 'magic', 'spell') ? 'arcana' : has('insight', 'read ') ? 'insight' : 'investigation';
      const { plan, res } = await roll(skill);
      const dc = 12;
      const pass = res.total >= dc;
      await show(skill[0].toUpperCase() + skill.slice(1), plan, res, dc, pass);
      const f = this.foes().find((x) => !this.comb(x).visibility?.acVisible);
      if (pass && f) {
        this.run({ type: 'encounter:set_visibility', combatantId: f, visibility: { acVisible: true, hpVisibility: 'bloodied' } });
        if ((this.aux.reveal[f] ?? 2) < 2) await this.reveal(f, 2, 'studied');
        this.say(`You read ${this.short(f)}'s guard: AC ${this.ac(f)}.`);
        this.addLog('Table', `Stand-in ruling: ${res.total} beats DC ${dc}. ${this.short(f)} has AC ${this.ac(f)}.`, 'info');
        await this.play({ k: 'learn', id: f, fact: `AC ${this.ac(f)}` });
      } else { this.say(pass ? 'You already know what there is to know.' : 'Nothing you can be sure of.'); this.addLog('Table', `Stand-in ruling: ${res.total} against DC ${dc}.`); }
    } else {
      const skill = has('jump', 'swing', 'vault', 'flip', 'leap', 'slide', 'chandelier', 'table', 'rope', 'tumble', 'balance') ? 'acrobatics' : has('climb', 'lift', 'push', 'shove', 'kick', 'break', 'throw', 'drag') ? 'athletics' : has('sneak', 'creep', 'hide', 'slip') ? 'stealth' : has('trick', 'feint', 'bluff', 'lie', 'distract') ? 'deception' : 'acrobatics';
      const { plan, res } = await roll(skill);
      const dc = 13;
      const pass = res.total >= dc;
      await show(skill[0].toUpperCase() + skill.slice(1), plan, res, dc, pass);
      this.say(pass ? 'It works, and it looks good doing it.' : 'Not quite how you pictured it.');
      this.addLog('Table', `Stand-in ruling: ${plan.title} ${res.total} against DC ${dc}: ${pass ? 'it works' : 'it does not'}. With a DM at the table, they decide what that changes.`);
    }
    await this.after();
  }

  // ------------------------------------------------------------ the view
  private tierOf(id: string): { tier: HealthTier; frac: number } {
    const c = this.comb(id);
    if (this.dead(id)) return { tier: 'dead', frac: 0 };
    if (c.hp <= 0) return { tier: 'down', frac: 0 };
    const f = c.hp / Math.max(1, c.maxHp);
    const tier: HealthTier = f >= 1 ? 'healthy' : f > 0.5 ? 'hurt' : f > 0.25 ? 'bloodied' : 'critical';
    return { tier, frac: f };
  }

  buildView(): GameView {
    const enc = this.enc;
    const figures: Record<string, FigureView> = {};
    const active = this.activeId();
    for (const id of Object.keys(enc.combatants)) {
      const c = this.comb(id);
      const { art, short } = figureArt(id, c.name);
      const party = c.side === 'party';
      const { tier, frac } = this.tierOf(id);
      const reveal = (this.aux.reveal[id] ?? 2) as 0 | 1 | 2;
      const exact = party || c.visibility?.hpVisibility === 'exact';
      const coarse = tier === 'healthy' ? 1 : tier === 'hurt' ? 0.75 : tier === 'bloodied' ? 0.45 : tier === 'critical' ? 0.2 : 0;
      const lo = this.aux.acLo[id], hi = this.aux.acHi[id];
      const effects = (enc.timedEffects as Any[]).filter((e) => e.targetId === id && e.visibility !== 'gm').map((e) => String(e.name).replace(/\s*\(.*\)$/, ''));
      if (this.aux.booming[id]) effects.push('Booming Blade');
      if (this.aux.sliver[id]) effects.push('Mind Sliver');
      if (this.aux.helped[id]) effects.push('Opening called');
      if (this.aux.blessed.includes(id) && this.comb(HERO)?.concentration?.spellId === 'bless') effects.push('Bless');
      figures[id] = {
        id, name: c.name, short, side: party ? 'party' : 'hostile', isHero: id === HERO, art, zoneId: this.zoneOf(id),
        hp: exact ? { cur: c.hp, max: c.maxHp, temp: c.tempHp } : null,
        tier: !exact && reveal === 0 && tier !== 'dead' ? 'unknown' : this.aux.yielded.includes(id) ? 'down' : tier,
        hpFrac: exact ? frac : reveal === 0 ? 1 : coarse,
        ac: party || c.visibility?.acVisible ? this.ac(id) : null,
        acRange: !party && !c.visibility?.acVisible && (lo != null || hi != null) ? [lo ?? 8, hi ?? 22] : null,
        conditions: [...c.conditions], effects, concentration: c.concentration?.spellName ?? null,
        reveal, dead: this.dead(id) || this.aux.yielded.includes(id), down: this.down(id), active: id === active,
        engagedWith: this.alive(id) ? this.engaged(id) : [],
        reactionReady: party ? !c.economy.reactionUsed : !this.aux.foeReaction[id],
        stealth: !!c.hidden, dodging: !!c.dodging || !!this.aux.foeDodging[id], displaced: !!c.displaced,
        deathSaves: c.usesDeathSaves ? { successes: c.deathSaves.successes, failures: c.deathSaves.failures } : null,
        notches: this.aux.notches[id] ?? 0,
        size: String(c.size ?? 'medium'), kind: creatureKind(c),
      };
    }
    const heroZone = this.zoneOf(HERO);
    const zones: ZoneView[] = Object.values(this.spatial.zones as Record<string, Any>).map((z) => {
      const here = z.id === heroZone;
      const locked = z.id === CELLAR;
      const fly = this.comb(HERO).speed.fly > 0;
      return {
        id: z.id, name: ZONE_NAMES[z.id]?.name ?? z.name, note: ZONE_NAMES[z.id]?.note ?? '', elevation: z.elevation ?? 0, here,
        figures: Object.keys(enc.combatants).filter((id) => this.zoneOf(id) === z.id && this.alive(id)),
        reachable: !here && !locked, locked, how: locked ? 'The trapdoor is locked (DC 14)' : fly ? 'Fly · 15 ft' : 'Stairs · 30 ft',
      };
    });
    return {
      phase: this.phase, round: enc.round, place: 'The Gilded Anchor', zoneLabel: ZONE_NAMES[heroZone]?.name ?? '', vibe: 'Red Dusk',
      activeId: active, isPlayerTurn: active === HERO && (this.phase === 'player' || this.phase === 'choice' || (this.phase === 'busy' && active === HERO)),
      order: (enc.order as Any[]).map((e) => e.combatantId).filter((id: string) => !!enc.combatants[id]),
      figures, hero: buildHeroView(this), cards: this.phase === 'title' ? [] : buildCards(this), zones, heroZone,
      log: this.log.slice(-120), narration: this.narration, reaction: this.reaction, choice: this.choice,
      canUndo: this.phase === 'player' && this.undoStack.length > 0,
      stats: { ...this.aux.stats, kills: [...this.aux.stats.kills] },
      busyLabel: active && active !== HERO ? `${this.short(active)} is acting` : '',
    };
  }
}

export { HERO, GARRICK, ELF, FLOOR, BALCONY, CELLAR, sleep };
