/**
 * Authoritative Solo + AI DM Session Host (`SessionHost`).
 *
 * Implements frozen `@table/engine/contracts` B1–B12:
 * - B1: Interleaved `Frame = { seq, beat, patch? }` delivery with monotonic `seq`
 * - B2: Single delivery path (`dispatchPlayerCommand` returns `CommandResult = { ok, seq }`;
 *       frames broadcast once over `HostMessage` subscribers)
 * - B3: Host-owned prompt deadlines (`msLeft` computed live)
 * - B5/B12: Persisted wound marks & `out` state (`dead | fled | yielded`)
 * - B7: `listPlaces()` -> `PlaceSummary[]`
 * - B8: `speak()` with `speakerId | null`, `name`, `kind | null`, `mood`, `text`
 * - B9: Closed `Vibe` union validated on `setScene()`
 * - B11: Campaign list/create, Hero import (`parseCharacterText`), closed `CharacterEdit`
 * - Seeded Host autopilot when `aiStatus.state === 'absent'`
 *
 * ZERO Electron imports, ZERO multiplayer lobby/tunnel coupling.
 */

import { produce } from 'immer';
import {
  addCombatantToEncounter,
  combatantFromCharacter,
  combatantFromStatblock,
  createEmptyCombatTracker,
  createEncounter,
  createTavernAmbushCampaign,
  derive,
  dispatchAction,
  effectiveAc,
  effectiveMaxHp,
  executeSoloPlayerCommand,
  finishPendingHit,
  normalizeVibe,
  parseCampaign,
  parseCharacter,
  parseCharacterText,
  projectGameView,
  rollDie,
  startCompoundMonsterTurn,
  type AbilityKey,
  type AiStatusView,
  type Beat,
  type Campaign,
  type Character,
  type ChoicePrompt,
  type CommandResult,
  type CompoundTurnAction,
  type Frame,
  type GameView,
  type HostMessage,
  type MonsterStatblock,
  type PendingHitPayload,
  type PlaceSummary,
  type PlayerCommand,
  type ReactionPrompt,
  type Rng,
  type RollPrompt,
  type SkillKey,
  type SpeakerView,
  type Vibe,
} from '@table/engine';
import type { CompendiumKind, CompendiumSearchHit, CompendiumSearchQuery } from '@table/compendium';
import { stepAutopilotTurns } from './autopilot';
import { ensureSrd51Seeded, importCompendiumPayload, importFiveEToolsFromDisk, type CompendiumImportSummary } from './compendiumImport';
import { SoloTableDb, type MemoryEntryRow } from './db';
import { discoverPlaces } from './places';

export type HostSubscriber = (msg: HostMessage) => void;

export interface SessionHostOptions {
  dbPath?: string;
  rng?: Rng;
  seedSrd?: boolean;
  assetsDir?: string;
  userPlacesDir?: string;
  /** Enable automatic seeded autopilot for non-hero turns when no MCP AI DM is connected (default: true). */
  autopilotWhenAbsent?: boolean;
}

export interface PendingRollResult {
  promptId: string;
  label: string;
  d20: number;
  bonus: number;
  total: number;
  dc: number | null;
  passed: boolean | null;
}

export interface RunMonsterTurnResult {
  ok: boolean;
  summary: string;
  beats: Beat[];
  awaitingReaction?: boolean;
  reactionPromptId?: string;
  reactionUsed?: string;
  error?: string;
}

export class SessionHost {
  readonly db: SoloTableDb;
  private readonly rng: Rng;
  private readonly placeDirs: Array<string | undefined>;
  private readonly autopilotWhenAbsent: boolean;
  private campaign: Campaign;
  private heroId: string;
  private frameSeq = 0;
  private subscribers = new Set<HostSubscriber>();

  // Host-owned live prompt overlays with authoritative expiry clocks (B3)
  private reaction: (ReactionPrompt & { expiresAt: number | null }) | null = null;
  private pendingHit: PendingHitPayload | null = null;
  private reactionPriorBeats: Beat[] = [];
  private reactionWaiter: ((res: RunMonsterTurnResult) => void) | null = null;
  private reactionResumeAutopilot = false;

  private choice: (ChoicePrompt & { expiresAt: number | null }) | null = null;
  private pendingRoll: (RollPrompt & { secretDc: number | null; expiresAt: number | null }) | null = null;
  private rollWaiter: ((res: PendingRollResult) => void) | null = null;

  private speaker: SpeakerView | null = null;
  private aiStatus: AiStatusView = { state: 'absent' };
  private playerSayQueue: Array<{ at: number; heroName: string; text: string }> = [];
  private recentBeats: Array<{ seq: number; at: number; summary: string }> = [];

  constructor(opts: SessionHostOptions = {}) {
    this.db = new SoloTableDb(opts.dbPath ?? ':memory:');
    this.rng = opts.rng ?? Math.random;
    this.placeDirs = [opts.assetsDir, opts.userPlacesDir];
    this.autopilotWhenAbsent = opts.autopilotWhenAbsent ?? true;

    const loaded = this.db.loadLatestCampaign();
    if (loaded) {
      this.campaign = loaded.campaign;
      this.heroId =
        (loaded.activeHeroId && this.campaign.party[loaded.activeHeroId] ? loaded.activeHeroId : Object.keys(this.campaign.party)[0]) ??
        'hero-maren';
    } else {
      this.campaign = createTavernAmbushCampaign();
      this.heroId = Object.keys(this.campaign.party)[0] ?? 'hero-maren';
      this.persist();
    }
    this.frameSeq = this.campaign.lastEventSeq ?? this.campaign.eventLog.length;

    for (const [id, ch] of Object.entries(this.campaign.party)) {
      this.db.saveHero(id, ch);
    }

    if (opts.seedSrd !== false) {
      void ensureSrd51Seeded(this.db).catch(() => {
        // Optional background SRD warm-up
      });
    }
  }

  async ready(): Promise<void> {
    await ensureSrd51Seeded(this.db);
  }

  // ---------------------------------------------------------------------------
  // Subscriptions, Frame Packaging (B1/B2), and Projections
  // ---------------------------------------------------------------------------

  subscribe(fn: HostSubscriber): () => void {
    this.subscribers.add(fn);
    return () => {
      this.subscribers.delete(fn);
    };
  }

  private broadcast(msg: HostMessage): void {
    for (const fn of this.subscribers) {
      try {
        fn(msg);
      } catch {
        // Isolate bad listener
      }
    }
  }

  private emitFrames(beats: Beat[], finalView?: GameView): { seq: number; view: GameView; frames: Frame[] } {
    const view = finalView ?? this.getPlayerView();
    if (beats.length === 0) {
      this.broadcast({ type: 'snapshot', view });
      return { seq: this.frameSeq, view, frames: [] };
    }

    const frames: Frame[] = beats.map((beat, idx) => {
      this.frameSeq += 1;
      const isLast = idx === beats.length - 1;
      // Attach shallow ViewPatch on the final beat (or death/damage/reveal/scene beats) so stage never spoils ahead
      const patch = isLast
        ? {
            seq: this.frameSeq,
            phase: view.phase,
            round: view.round,
            placeId: view.placeId,
            place: view.place,
            vibe: view.vibe,
            activeId: view.activeId,
            isPlayerTurn: view.isPlayerTurn,
            figures: view.figures,
            hero: view.hero,
            cards: view.cards,
            zones: view.zones,
            heroZone: view.heroZone,
            narration: view.narration,
            speaker: view.speaker,
            reaction: view.reaction,
            choice: view.choice,
            pendingRoll: view.pendingRoll,
            stats: view.stats,
          }
        : undefined;
      return { seq: this.frameSeq, beat, ...(patch ? { patch } : {}) };
    });

    const syncedView: GameView = { ...view, seq: this.frameSeq };
    this.broadcast({ type: 'frames', frames, view: syncedView });
    return { seq: this.frameSeq, view: syncedView, frames };
  }

  private persist(eventKind?: string, eventSummary?: string): void {
    this.db.saveCampaign(this.campaign, this.heroId);
    if (eventKind && eventSummary) {
      const seq = this.frameSeq + 1;
      this.recentBeats.push({ seq, at: Date.now(), summary: eventSummary });
      if (this.recentBeats.length > 60) this.recentBeats.shift();
      this.db.appendCampaignEvent(this.campaign.id, seq, eventKind, eventSummary, { round: this.campaign.encounter?.round ?? 1 });
    }
  }

  private liveMsLeft(expiresAt: number | null): number | null {
    return expiresAt === null ? null : Math.max(0, expiresAt - Date.now());
  }

  /** Strictly player-filtered `GameView` (B1–B12, ZERO GM secret leaks). */
  getPlayerView(): GameView {
    const reactionView: ReactionPrompt | null = this.reaction
      ? {
          promptId: this.reaction.promptId,
          title: this.reaction.title,
          line: this.reaction.line,
          msLeft: this.liveMsLeft(this.reaction.expiresAt),
          attackerId: this.reaction.attackerId,
          targetId: this.reaction.targetId,
          options: this.reaction.options,
        }
      : null;

    const choiceView: ChoicePrompt | null = this.choice
      ? {
          promptId: this.choice.promptId,
          title: this.choice.title,
          line: this.choice.line,
          msLeft: this.liveMsLeft(this.choice.expiresAt),
          kind: this.choice.kind,
          options: this.choice.options,
        }
      : null;

    const rollView: RollPrompt | null = this.pendingRoll
      ? {
          promptId: this.pendingRoll.promptId,
          title: this.pendingRoll.title,
          line: this.pendingRoll.line,
          msLeft: this.liveMsLeft(this.pendingRoll.expiresAt),
          purpose: this.pendingRoll.purpose,
          ability: this.pendingRoll.ability,
          skill: this.pendingRoll.skill,
          dc: this.pendingRoll.dc,
          label: this.pendingRoll.label,
          reason: this.pendingRoll.reason,
        }
      : null;

    return projectGameView(this.campaign, {
      heroId: this.heroId,
      seq: this.frameSeq,
      reaction: reactionView,
      choice: choiceView,
      pendingRoll: rollView,
      speaker: this.speaker,
      aiStatus: this.aiStatus,
    });
  }

  /** Unredacted authoritative GM state (strictly for local `@table/ai-dm`). */
  getGmSnapshot(opts: { sinceSeq?: number } = {}) {
    const seq = this.frameSeq;
    const scene = this.campaign.scenes[this.campaign.activeSceneId];
    const hero = this.campaign.party[this.heroId]!;
    const heroD = derive(hero);
    const enc = this.campaign.encounter;
    const placements = scene?.spatial.mode === 'zones' ? scene.spatial.placements : {};
    const heroCombatant = enc?.combatants[this.heroId];

    const since = opts.sinceSeq ?? -1;
    const recentDelta = this.recentBeats.filter((b) => b.seq > since).slice(-12).map((b) => ({ seq: b.seq, summary: b.summary }));

    return {
      seq,
      campaignId: this.campaign.id,
      campaignName: this.campaign.name,
      heroId: this.heroId,
      places: this.listPlaces().map((p) => ({ id: p.id, title: p.title, stands: p.stands, vibes: p.vibes })),
      scene: {
        id: scene?.id ?? 'unknown',
        title: scene?.title ?? 'Unknown Place',
        vibe: normalizeVibe(scene?.ambientHint || scene?.mood),
        description: (scene?.description ?? '').slice(0, 240),
        zones: scene?.spatial.mode === 'zones' ? Object.values(scene.spatial.zones).map((z) => ({ id: z.id, name: z.name })) : [],
      },
      hero: {
        id: this.heroId,
        name: hero.identity.name,
        hp: heroCombatant ? heroCombatant.hp : hero.vitals.hp,
        maxHp: heroCombatant ? effectiveMaxHp(heroCombatant) : hero.vitals.maxHp,
        ac: heroCombatant ? effectiveAc(heroCombatant).total : heroD.ac.total.total,
        conditions: [...(heroCombatant?.conditions ?? hero.combat.conditions)],
        zone: placements[this.heroId]?.zoneId ?? 'floor',
        concentration: heroCombatant?.concentration?.spellName ?? (hero.combat.concentration ? String(hero.combat.concentration) : null),
      },
      encounter: enc
        ? {
            active: enc.active,
            round: enc.round,
            activeCombatantId: enc.order[enc.turnIndex]?.combatantId ?? null,
            combatants: Object.values(enc.combatants).map((c) => ({
              id: c.id,
              name: c.name,
              side: c.side,
              hp: c.hp,
              maxHp: effectiveMaxHp(c),
              ac: effectiveAc(c).total,
              hidden: c.visibility.hidden,
              out: enc.tracker?.outByCombatant?.[c.id] ?? null,
              conditions: [...c.conditions],
              zone: placements[c.id]?.zoneId ?? 'floor',
            })),
          }
        : null,
      pendingReaction: this.reaction ? { promptId: this.reaction.promptId, title: this.reaction.title } : null,
      pendingRoll: this.pendingRoll ? { promptId: this.pendingRoll.promptId, label: this.pendingRoll.label, secretDc: this.pendingRoll.secretDc } : null,
      recentPlayerSays: this.playerSayQueue.slice(-5),
      recentDelta,
    };
  }

  getCampaign(): Campaign {
    return this.campaign;
  }

  getActiveHeroId(): string {
    return this.heroId;
  }

  listPlaces(): PlaceSummary[] {
    return discoverPlaces(this.placeDirs);
  }

  setAiStatus(status: AiStatusView): void {
    this.aiStatus = status;
    this.broadcast({ type: 'ai_status', state: status.state, ...(status.label ? { label: status.label } : {}) });
  }

  // ---------------------------------------------------------------------------
  // Player Command Execution (B2: returns CommandResult ack; frames emit once!)
  // ---------------------------------------------------------------------------

  dispatchPlayerCommand(cmd: PlayerCommand): CommandResult {
    // 1. Live Reaction Response (unblocks awaiting AI DM `run_turn` or resumes autopilot)
    if (cmd.t === 'respond_reaction') {
      if (!this.reaction || !this.pendingHit || this.reaction.promptId !== cmd.promptId) {
        return { ok: false, error: 'No matching reaction prompt active' };
      }
      const outcome = finishPendingHit(
        this.campaign,
        this.heroId,
        this.pendingHit,
        cmd.optionId,
        [],
        { rng: this.rng },
      );
      this.campaign = outcome.campaign;
      const prior = this.reactionPriorBeats;
      const waiter = this.reactionWaiter;
      const resumeAuto = this.reactionResumeAutopilot;
      this.reaction = null;
      this.pendingHit = null;
      this.reactionPriorBeats = [];
      this.reactionWaiter = null;
      this.reactionResumeAutopilot = false;

      this.persist('reaction', outcome.summary);
      const emitted = this.emitFrames(outcome.beats);

      if (waiter) {
        waiter({
          ok: outcome.ok,
          summary: outcome.summary,
          beats: [...prior, ...outcome.beats],
          reactionUsed: cmd.optionId,
        });
      } else if (resumeAuto && this.autopilotWhenAbsent && this.aiStatus.state === 'absent') {
        this.manageEncounter({ action: 'next_turn' });
        void stepAutopilotTurns(this);
      }

      return outcome.ok ? { ok: true, seq: emitted.seq } : { ok: false, error: outcome.error ?? 'Reaction failed' };
    }

    // 2. Live Requested Roll Response (unblocks awaiting AI DM `request_roll`)
    if (cmd.t === 'respond_roll') {
      if (!this.pendingRoll || this.pendingRoll.promptId !== cmd.promptId) {
        return { ok: false, error: 'No matching roll prompt active' };
      }
      const pr = this.pendingRoll;
      const hero = this.campaign.party[this.heroId]!;
      const d = derive(hero);
      const d20 = rollDie(this.rng, 20);
      let bonus = 0;
      if (pr.purpose === 'save' && pr.ability) {
        bonus = d.saves[pr.ability.toUpperCase() as AbilityKey]?.bonus.total ?? 0;
      } else if (pr.skill) {
        bonus = d.skills[pr.skill.toLowerCase() as SkillKey]?.bonus.total ?? 0;
      } else if (pr.ability) {
        bonus = d.abilities[pr.ability.toUpperCase() as AbilityKey]?.mod ?? 0;
      }
      const total = d20 + bonus;
      const dc = pr.secretDc;
      const passed = dc !== null ? total >= dc : null;
      const beat: Beat = {
        k: 'd20',
        who: this.heroId,
        purpose: pr.purpose,
        label: pr.label,
        d20s: [d20],
        kept: d20,
        mode: 'normal',
        bonus,
        extra: 0,
        total,
        versus: pr.dc,
        versusLabel: pr.dc !== null ? `DC ${pr.dc}` : '',
        outcome: passed === true ? 'pass' : passed === false ? 'fail' : d20 === 20 ? 'crit' : d20 === 1 ? 'nat1' : 'none',
        hero: true,
        targetId: null,
        labels: {},
        knownVersus: pr.dc !== null,
      };

      const waiter = this.rollWaiter;
      this.pendingRoll = null;
      this.rollWaiter = null;

      this.campaign = produce(this.campaign, (draft) => {
        draft.chronicle.push({
          id: `roll-${Date.now()}`,
          at: Date.now(),
          kind: 'roll',
          visibility: 'party',
          speaker: hero.identity.name,
          text: `${pr.label}: rolled ${total} (d20=${d20} + ${bonus})${passed !== null ? (passed ? ' — PASS' : ' — FAIL') : ''}.`,
        });
        draft.updatedAt = Date.now();
      });
      this.persist('roll', `${pr.label} = ${total}`);
      const emitted = this.emitFrames([beat]);

      if (waiter) {
        waiter({ promptId: pr.promptId, label: pr.label, d20, bonus, total, dc, passed });
      }
      return { ok: true, seq: emitted.seq };
    }

    // 3. Choice Prompt Response
    if (cmd.t === 'respond_choice') {
      if (!this.choice || this.choice.promptId !== cmd.promptId) {
        return { ok: false, error: 'No matching choice prompt active' };
      }
      this.choice = null;
      const emitted = this.emitFrames([]);
      return { ok: true, seq: emitted.seq };
    }

    // 4. Standard Pure Solo Command
    const res = executeSoloPlayerCommand(this.campaign, this.heroId, cmd, { rng: this.rng });
    if (!res.ok) {
      return { ok: false, error: res.error ?? 'Command failed' };
    }
    this.campaign = res.campaign;
    if (res.playerSay) {
      const heroName = this.campaign.party[this.heroId]?.identity.name ?? 'Hero';
      this.playerSayQueue.push({ at: Date.now(), heroName, text: res.playerSay });
      if (this.playerSayQueue.length > 20) this.playerSayQueue.shift();
    }
    this.persist(cmd.t, `Player executed ${cmd.t}`);
    const emitted = this.emitFrames(res.beats);

    // If player ended turn and no external MCP AI DM is attached, run seeded autopilot cleanly!
    if (cmd.t === 'end_turn' && this.autopilotWhenAbsent && this.aiStatus.state === 'absent') {
      void stepAutopilotTurns(this);
    }

    return { ok: true, seq: emitted.seq };
  }

  /** Explicit autopilot step trigger (useful for Playwright / unit tests). */
  async runAutopilot(): Promise<number> {
    return stepAutopilotTurns(this);
  }

  // ---------------------------------------------------------------------------
  // AI-DM Direct Mutations (Called by `@table/ai-dm` 9 Compound Tools)
  // ---------------------------------------------------------------------------

  setScene(input: {
    placeId: string;
    title: string;
    line?: string;
    vibe?: Vibe | string;
    description?: string;
    narration?: string;
    zones?: Array<{ id: string; name: string; elevation?: number; note?: string; stand?: string }>;
  }): { ok: true; view: GameView; beats: Beat[] } {
    const now = Date.now();
    const vibe: Vibe = normalizeVibe(input.vibe);

    this.campaign = produce(this.campaign, (draft) => {
      const existing = draft.scenes[input.placeId];
      const nextZones =
        input.zones && input.zones.length > 0
          ? Object.fromEntries(
              input.zones.map((z) => [
                z.id,
                {
                  id: z.id,
                  name: z.name,
                  description: z.note ?? '',
                  elevation: z.elevation ?? 0,
                  terrain: 'normal' as const,
                  light: 'bright' as const,
                  visibility: 'party' as const,
                },
              ]),
            )
          : existing?.spatial.mode === 'zones'
            ? existing.spatial.zones
            : {
                floor: {
                  id: 'floor',
                  name: input.title,
                  description: input.description ?? '',
                  elevation: 0,
                  terrain: 'normal' as const,
                  light: 'bright' as const,
                  visibility: 'party' as const,
                },
              };

      const zoneIds = Object.keys(nextZones);
      const defaultZone = zoneIds[0] ?? 'floor';
      const edges =
        zoneIds.length > 1
          ? zoneIds.slice(1).map((zid, idx) => ({
              id: `edge-${idx}`,
              fromZoneId: defaultZone,
              toZoneId: zid,
              kind: 'open' as const,
              bidirectional: true,
            }))
          : existing?.spatial.mode === 'zones'
            ? existing.spatial.edges
            : [];

      draft.scenes[input.placeId] = {
        id: input.placeId,
        title: input.title,
        ...(input.line ? { subtitle: input.line } : {}),
        description: input.description ?? input.narration ?? existing?.description ?? '',
        mood: existing?.mood ?? 'tense',
        lightingTemp: existing?.lightingTemp ?? 'warm',
        ambientHint: vibe,
        visibility: 'party',
        spatial: {
          mode: 'zones',
          zones: nextZones,
          edges,
          placements: {
            [this.heroId]: { zoneId: defaultZone, engagedWith: [], cover: 'none', elevation: 0 },
          },
        },
      };
      if (input.zones && draft.encounter) {
        if (!draft.encounter.tracker) draft.encounter.tracker = createEmptyCombatTracker(draft.encounter.round);
        if (!draft.encounter.tracker.zoneStands) draft.encounter.tracker.zoneStands = {};
        for (const z of input.zones) {
          if (z.stand) draft.encounter.tracker.zoneStands[z.id] = z.stand;
        }
      }
      draft.activeSceneId = input.placeId;
      if (input.narration?.trim()) {
        draft.chronicle.push({
          id: `scene-${now}`,
          at: now,
          kind: 'scene_shift',
          visibility: 'party',
          speaker: 'DM',
          text: input.narration.trim(),
        });
      }
      draft.updatedAt = now;
    });

    const beats: Beat[] = [
      { k: 'scene_change', placeId: input.placeId, title: input.title, line: input.line, vibe, narration: input.narration },
    ];
    if (input.narration?.trim()) {
      beats.push({ k: 'narrate', speaker: 'DM', text: input.narration.trim() });
    }
    this.persist('set_scene', `Scene -> ${input.title}`);
    const emitted = this.emitFrames(beats);
    return { ok: true, view: emitted.view, beats };
  }

  /** B8: Speaker is a figure on stage (`speakerId`) or a creature kind (`kind`), never a bespoke portrait URL. */
  speak(input: {
    speakerId?: string | null;
    name: string;
    kind?: string | null;
    mood?: string | null;
    text: string;
  }): { ok: true; view: GameView; beats: Beat[] } {
    const now = Date.now();
    this.speaker = {
      speakerId: input.speakerId ?? null,
      name: input.name,
      kind: input.kind ?? 'humanoid',
      mood: input.mood ?? null,
      text: input.text,
    };
    this.campaign = produce(this.campaign, (draft) => {
      draft.chronicle.push({
        id: `speak-${now}`,
        at: now,
        kind: 'npc_dialogue',
        visibility: 'party',
        speaker: input.name,
        text: input.text,
      });
      draft.updatedAt = now;
    });
    const beats: Beat[] = [
      {
        k: 'speak',
        speakerId: this.speaker.speakerId,
        name: this.speaker.name,
        kind: this.speaker.kind,
        ...(this.speaker.mood ? { mood: this.speaker.mood } : {}),
        text: this.speaker.text,
      },
    ];
    this.persist('speak', `${input.name}: ${input.text.slice(0, 60)}`);
    const emitted = this.emitFrames(beats);
    return { ok: true, view: emitted.view, beats };
  }

  manageEncounter(input: {
    action: 'start' | 'end' | 'spawn' | 'remove' | 'reveal' | 'hide' | 'move' | 'next_turn' | 'mark_out';
    combatantId?: string;
    name?: string;
    statblock?: MonsterStatblock;
    compendiumMonsterId?: string;
    zoneId?: string;
    hidden?: boolean;
    side?: 'hostile' | 'party' | 'neutral';
    outWhy?: 'fled' | 'yielded';
  }): { ok: boolean; summary: string; view: GameView; beats: Beat[]; error?: string } {
    const now = Date.now();
    const beats: Beat[] = [];
    let summary = '';

    if (input.action === 'start') {
      const hero = this.campaign.party[this.heroId]!;
      const heroComb = combatantFromCharacter(hero, { id: this.heroId, characterId: this.heroId });
      const enc = createEncounter({
        id: `enc-${now}`,
        name: this.campaign.scenes[this.campaign.activeSceneId]?.title ?? 'Encounter',
        combatants: [heroComb],
      });
      enc.tracker = createEmptyCombatTracker(1);
      this.campaign = produce(this.campaign, (draft) => {
        draft.encounter = enc;
        draft.updatedAt = now;
      });
      const scene = this.campaign.scenes[this.campaign.activeSceneId];
      beats.push({ k: 'encounter_start', place: scene?.id ?? 'gilded-anchor', title: scene?.title ?? 'Encounter' });
      summary = 'Encounter started.';
    } else if (input.action === 'end') {
      this.campaign = produce(this.campaign, (draft) => {
        if (draft.encounter) draft.encounter.active = false;
        draft.updatedAt = now;
      });
      beats.push({ k: 'encounter_end', outcome: 'ended' }, { k: 'victory' });
      summary = 'Encounter ended.';
    } else if (input.action === 'mark_out' && input.combatantId) {
      const cid = input.combatantId;
      const why = input.outWhy ?? 'yielded';
      let allOut = false;
      this.campaign = produce(this.campaign, (draft) => {
        if (!draft.encounter) return;
        if (!draft.encounter.tracker) draft.encounter.tracker = createEmptyCombatTracker(draft.encounter.round);
        if (!draft.encounter.tracker.outByCombatant) draft.encounter.tracker.outByCombatant = {};
        draft.encounter.tracker.outByCombatant[cid] = why;
        if (why === 'yielded' && !draft.encounter.tracker.yieldedIds.includes(cid)) {
          draft.encounter.tracker.yieldedIds.push(cid);
        }
        const hostilesLeft = Object.entries(draft.encounter.combatants).some(([id, c]) => {
          if (c.side !== 'hostile') return false;
          return !draft.encounter!.tracker!.outByCombatant?.[id] && c.hp > 0;
        });
        if (!hostilesLeft) {
          draft.encounter.active = false;
          allOut = true;
        }
        draft.updatedAt = now;
      });
      beats.push({ k: 'out', id: cid, why });
      if (allOut) beats.push({ k: 'encounter_end', outcome: 'victory' }, { k: 'victory' });
      summary = `${cid} ${why}.`;
    } else if (input.action === 'spawn') {
      let sb = input.statblock;
      if (!sb && input.compendiumMonsterId) {
        const entry = this.db.getCompendiumEntry('monster', input.compendiumMonsterId);
        if (entry) sb = entry.data as unknown as MonsterStatblock;
      }
      if (!sb) {
        sb = {
          id: input.combatantId ?? `foe-${now}`,
          name: input.name ?? 'Bandit',
          size: 'medium',
          creatureType: 'humanoid',
          cr: 0.25,
          xp: 50,
          ac: 12,
          hp: 11,
          speed: { walk: 30 },
          abilities: { STR: 11, DEX: 12, CON: 12, INT: 10, WIS: 10, CHA: 10 },
          actions: [
            {
              id: 'scimitar',
              name: 'Scimitar',
              kind: 'melee',
              toHit: 3,
              reachFt: 5,
              damage: [{ formula: '1d6+1', damageType: 'slashing', doublesOnCrit: true }],
            },
          ],
        };
      }
      const cid = input.combatantId ?? `${sb.id}-${Math.floor(now % 10000)}`;
      const comb = combatantFromStatblock(sb, { id: cid, name: input.name ?? sb.name, side: input.side ?? 'hostile' });
      if (input.hidden) comb.visibility.hidden = true;
      this.campaign = produce(this.campaign, (draft) => {
        if (!draft.encounter) {
          const hc = combatantFromCharacter(draft.party[this.heroId]!, { id: this.heroId, characterId: this.heroId });
          draft.encounter = createEncounter({
            id: `enc-${now}`,
            name: draft.scenes[draft.activeSceneId]?.title ?? 'Encounter',
            combatants: [hc],
          });
          draft.encounter.tracker = createEmptyCombatTracker(1);
        }
        draft.encounter = addCombatantToEncounter(draft.encounter, comb, { initiative: 10 });
        if (!draft.encounter.tracker) draft.encounter.tracker = createEmptyCombatTracker(draft.encounter.round);
        draft.encounter.tracker.revealTier[cid] = input.hidden ? 0 : 2;
        const sc = draft.scenes[draft.activeSceneId];
        if (sc?.spatial.mode === 'zones') {
          const z = input.zoneId ?? Object.keys(sc.spatial.zones)[0] ?? 'floor';
          sc.spatial.placements[cid] = { zoneId: z, engagedWith: [], cover: 'none', elevation: 0 };
        }
        draft.updatedAt = now;
      });
      if (!input.hidden) beats.push({ k: 'reveal', id: cid, stage: 2, why: 'Entered the scene' });
      summary = `Spawned ${comb.name} (${cid})${input.hidden ? ' [hidden]' : ''}.`;
    } else if ((input.action === 'reveal' || input.action === 'hide') && input.combatantId) {
      const cid = input.combatantId;
      const hide = input.action === 'hide';
      this.campaign = produce(this.campaign, (draft) => {
        const c = draft.encounter?.combatants[cid];
        if (c) c.visibility.hidden = hide;
        if (draft.encounter) {
          if (!draft.encounter.tracker) draft.encounter.tracker = createEmptyCombatTracker(draft.encounter.round);
          draft.encounter.tracker.revealTier[cid] = hide ? 0 : 2;
        }
        draft.updatedAt = now;
      });
      if (!hide) beats.push({ k: 'reveal', id: cid, stage: 2, why: 'Revealed by DM' });
      summary = `${hide ? 'Hidden' : 'Revealed'} ${cid}.`;
    } else if (input.action === 'remove' && input.combatantId) {
      const cid = input.combatantId;
      this.campaign = produce(this.campaign, (draft) => {
        if (draft.encounter) {
          delete draft.encounter.combatants[cid];
          draft.encounter.order = draft.encounter.order.filter((o) => o.combatantId !== cid);
        }
        draft.updatedAt = now;
      });
      summary = `Removed ${cid}.`;
    } else if (input.action === 'move' && input.combatantId && input.zoneId) {
      const res = dispatchAction(
        this.campaign,
        { role: 'gm', name: 'AI DM' },
        { type: 'spatial:move_combatant', move: { kind: 'move_to_zone', combatantId: input.combatantId, zoneId: input.zoneId, override: true } },
        this.rng,
        { now },
      );
      if (!res.ok) return { ok: false, summary: '', view: this.getPlayerView(), beats: [], error: res.error };
      this.campaign = res.campaign;
      beats.push({ k: 'move', who: input.combatantId, fromZone: '', toZone: input.zoneId, how: 'walk', targetId: null });
      summary = `Moved ${input.combatantId} to ${input.zoneId}.`;
    } else if (input.action === 'next_turn') {
      const res = dispatchAction(this.campaign, { role: 'gm', name: 'AI DM' }, { type: 'encounter:advance_turn' }, this.rng, { now });
      if (!res.ok) return { ok: false, summary: '', view: this.getPlayerView(), beats: [], error: res.error };
      this.campaign = res.campaign;
      const active = this.campaign.encounter?.order[this.campaign.encounter.turnIndex]?.combatantId;
      if (active) beats.push({ k: 'turn_start', id: active, isHero: active === this.heroId, round: this.campaign.encounter?.round ?? 1 });
      summary = `Advanced turn to ${active ?? 'next'}.`;
    }

    this.persist('manage_encounter', summary || input.action);
    const emitted = this.emitFrames(beats);
    return { ok: true, summary, view: emitted.view, beats };
  }

  /**
   * Compound monster/NPC turn (`run_turn` MCP tool & Host autopilot).
   * Pauses with a host-clocked `ReactionPrompt` (`msLeft`) whenever an eligible hero reaction triggers.
   */
  async runMonsterTurn(
    action: CompoundTurnAction,
    opts: { waitForReactionMs?: number } = {},
  ): Promise<RunMonsterTurnResult> {
    const waitMs = opts.waitForReactionMs ?? 15_000;
    const start = startCompoundMonsterTurn(this.campaign, this.heroId, action, {
      rng: this.rng,
      reactionTimerMs: waitMs > 0 ? waitMs : null,
    });
    if (!start.ok) {
      return { ok: false, summary: '', beats: [], error: start.error };
    }
    this.campaign = start.campaign;

    if (start.reactionPrompt && start.pendingHit) {
      this.reaction = {
        ...start.reactionPrompt,
        expiresAt: waitMs > 0 ? Date.now() + waitMs : null,
      };
      this.pendingHit = start.pendingHit;
      this.reactionPriorBeats = start.beats;
      this.reactionResumeAutopilot = waitMs === 0 && this.aiStatus.state === 'absent';
      this.persist('run_turn_pause', start.summary);
      this.emitFrames(start.beats);

      if (waitMs <= 0) {
        return {
          ok: true,
          summary: start.summary,
          beats: start.beats,
          awaitingReaction: true,
          reactionPromptId: start.reactionPrompt.promptId,
        };
      }

      return new Promise<RunMonsterTurnResult>((resolveWait) => {
        const promptId = start.reactionPrompt!.promptId;
        const timer = setTimeout(() => {
          if (this.reaction?.promptId === promptId) {
            this.reactionWaiter = null;
            this.dispatchPlayerCommand({ t: 'respond_reaction', promptId, optionId: 'pass' });
            resolveWait({
              ok: true,
              summary: `${start.summary} (timed out — player took hit).`,
              beats: start.beats,
              reactionUsed: 'pass',
            });
          }
        }, waitMs);

        this.reactionWaiter = (resolved) => {
          clearTimeout(timer);
          resolveWait(resolved);
        };
      });
    }

    this.persist('run_turn', start.summary);
    this.emitFrames(start.beats);
    return { ok: true, summary: start.summary, beats: start.beats };
  }

  /**
   * Request a player skill check or saving throw (`request_roll` MCP tool).
   * Keeps `secretDc` private unless `revealDc: true`.
   */
  async requestPlayerRoll(
    input: {
      purpose: 'check' | 'save';
      ability?: AbilityKey;
      skill?: SkillKey;
      dc?: number;
      revealDc?: boolean;
      label: string;
      reason: string;
    },
    opts: { waitForRollMs?: number } = {},
  ): Promise<{ awaitingRoll?: boolean; promptId: string; result?: PendingRollResult }> {
    const waitMs = opts.waitForRollMs ?? 30_000;
    const promptId = `roll-${Date.now()}`;
    const dcPublic = input.revealDc && input.dc !== undefined ? input.dc : null;
    this.pendingRoll = {
      promptId,
      title: input.label,
      line: input.reason,
      msLeft: waitMs > 0 ? waitMs : null,
      expiresAt: waitMs > 0 ? Date.now() + waitMs : null,
      purpose: input.purpose,
      ability: input.ability,
      skill: input.skill,
      dc: dcPublic,
      secretDc: input.dc ?? null,
      label: input.label,
      reason: input.reason,
    };

    const beat: Beat = {
      k: 'roll_requested',
      promptId,
      purpose: input.purpose,
      ability: input.ability,
      skill: input.skill,
      dc: dcPublic,
      label: input.label,
      reason: input.reason,
    };
    this.emitFrames([beat]);

    if (waitMs <= 0) {
      return { awaitingRoll: true, promptId };
    }

    return new Promise((resolveWait) => {
      const timer = setTimeout(() => {
        if (this.pendingRoll?.promptId === promptId) {
          this.rollWaiter = null;
          this.dispatchPlayerCommand({ t: 'respond_roll', promptId });
        }
      }, waitMs);
      this.rollWaiter = (result) => {
        clearTimeout(timer);
        resolveWait({ promptId, result });
      };
    });
  }

  modifyTable(input: {
    targetId?: string;
    hpDelta?: number;
    setHp?: number;
    tempHp?: number;
    addCondition?: string;
    removeCondition?: string;
    rest?: 'short' | 'long';
    grantGoldGp?: number;
    note?: string;
  }): { ok: boolean; summary: string; view: GameView } {
    const targetId = input.targetId ?? this.heroId;
    const parts: string[] = [];

    if (input.rest) {
      const res = executeSoloPlayerCommand(this.campaign, this.heroId, { t: 'character_edit', edit: { op: 'rest', kind: input.rest } }, { rng: this.rng });
      if (res.ok) {
        this.campaign = res.campaign;
        parts.push(`${input.rest} rest completed`);
      }
    }

    this.campaign = produce(this.campaign, (draft) => {
      const comb = draft.encounter?.combatants[targetId];
      const hero = draft.party[targetId];

      if (input.setHp !== undefined) {
        if (comb) comb.hp = Math.max(0, Math.min(effectiveMaxHp(comb), input.setHp));
        if (hero) hero.vitals.hp = Math.max(0, Math.min(hero.vitals.maxHp, input.setHp));
        parts.push(`${targetId} HP=${input.setHp}`);
      } else if (input.hpDelta !== undefined) {
        if (comb) comb.hp = Math.max(0, Math.min(effectiveMaxHp(comb), comb.hp + input.hpDelta));
        if (hero) hero.vitals.hp = Math.max(0, Math.min(hero.vitals.maxHp, hero.vitals.hp + input.hpDelta));
        parts.push(`${targetId} HP ${input.hpDelta >= 0 ? '+' : ''}${input.hpDelta}`);
      }

      if (input.tempHp !== undefined) {
        if (comb) comb.tempHp = Math.max(comb.tempHp, input.tempHp);
        if (hero) hero.vitals.temp = Math.max(hero.vitals.temp, input.tempHp);
        parts.push(`${targetId} tempHP=${input.tempHp}`);
      }

      if (input.addCondition) {
        const cond = input.addCondition as never;
        if (comb && !comb.conditions.includes(cond)) comb.conditions.push(cond);
        if (hero && !hero.combat.conditions.includes(cond)) hero.combat.conditions.push(cond);
        parts.push(`+${input.addCondition}`);
      }

      if (input.removeCondition) {
        if (comb) comb.conditions = comb.conditions.filter((c) => c !== input.removeCondition);
        if (hero) hero.combat.conditions = hero.combat.conditions.filter((c) => c !== input.removeCondition);
        parts.push(`-${input.removeCondition}`);
      }

      if (input.grantGoldGp && input.grantGoldGp > 0) {
        draft.partyStash.coins.gp += input.grantGoldGp;
        parts.push(`+${input.grantGoldGp} gp`);
      }

      if (input.note?.trim()) {
        draft.chronicle.push({
          id: `mod-${Date.now()}`,
          at: Date.now(),
          kind: 'ruling',
          visibility: 'party',
          speaker: 'DM',
          text: input.note.trim(),
        });
      }
      draft.updatedAt = Date.now();
    });

    const summary = parts.join(', ') || 'Table updated.';
    this.persist('modify_table', summary);
    const emitted = this.emitFrames([]);
    return { ok: true, summary, view: emitted.view };
  }

  // ---------------------------------------------------------------------------
  // Memory, Compendium, Campaigns & Heroes (B11)
  // ---------------------------------------------------------------------------

  searchMemory(opts: { query?: string; kind?: string; includeGmSecrets: boolean; limit?: number }): MemoryEntryRow[] {
    return this.db.searchMemory(this.campaign.id, opts);
  }

  upsertMemory(entry: Omit<MemoryEntryRow, 'campaignId' | 'updatedAt'>): MemoryEntryRow {
    return this.db.upsertMemory({ ...entry, campaignId: this.campaign.id });
  }

  deleteMemory(id: string): boolean {
    return this.db.deleteMemory(this.campaign.id, id);
  }

  searchCompendium(query: CompendiumSearchQuery): CompendiumSearchHit[] {
    return this.db.searchCompendium(query);
  }

  getCompendiumEntry(kind: CompendiumKind, id: string) {
    return this.db.getCompendiumEntry(kind, id);
  }

  importFiveEToolsDir(dirPath: string, opts?: { packId?: string; packName?: string; edition?: '2014' | 'all' }): CompendiumImportSummary {
    return importFiveEToolsFromDisk(this.db, dirPath, opts);
  }

  importCompendiumJson(payload: unknown, opts?: { format?: '5etools' | 'homebrew' | 'auto'; packId?: string; packName?: string }): CompendiumImportSummary {
    return importCompendiumPayload(this.db, payload, opts);
  }

  saveHero(heroId: string, rawHero: unknown): { ok: boolean; error?: string } {
    const parsed = parseCharacter(rawHero);
    if (!parsed.ok) return { ok: false, error: parsed.errors.join('; ') };
    this.db.saveHero(heroId, parsed.character);
    this.campaign = produce(this.campaign, (draft) => {
      draft.party[heroId] = parsed.character;
      draft.updatedAt = Date.now();
    });
    this.persist('save_hero', `Saved hero ${parsed.character.identity.name}`);
    this.emitFrames([]);
    return { ok: true };
  }

  importHeroText(rawText: string, heroId?: string): { ok: boolean; id?: string; name?: string; error?: string } {
    const parsed = parseCharacterText(rawText);
    if (!parsed.ok) return { ok: false, error: parsed.errors.join('; ') };
    const id = heroId || `hero-${parsed.character.identity.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || Date.now()}`;
    const saved = this.saveHero(id, parsed.character);
    if (!saved.ok) return { ok: false, error: saved.error };
    this.activateHero(id);
    return { ok: true, id, name: parsed.character.identity.name };
  }

  activateHero(heroId: string): { ok: boolean; error?: string } {
    if (!this.campaign.party[heroId]) {
      const stored = this.db.loadHero(heroId);
      if (!stored) return { ok: false, error: `Hero not found: ${heroId}` };
      this.campaign = produce(this.campaign, (draft) => {
        draft.party[heroId] = stored;
      });
    }
    this.heroId = heroId;
    this.persist('activate_hero', `Active hero -> ${heroId}`);
    this.emitFrames([]);
    return { ok: true };
  }

  switchCampaign(campaignId: string): { ok: boolean; view?: GameView; error?: string } {
    const loaded = this.db.loadCampaign(campaignId);
    if (!loaded) return { ok: false, error: `Campaign not found: ${campaignId}` };
    this.campaign = loaded.campaign;
    this.heroId =
      (loaded.activeHeroId && this.campaign.party[loaded.activeHeroId] ? loaded.activeHeroId : Object.keys(this.campaign.party)[0]) ??
      this.heroId;
    this.reaction = null;
    this.pendingHit = null;
    this.pendingRoll = null;
    this.speaker = null;
    const emitted = this.emitFrames([]);
    return { ok: true, view: emitted.view };
  }

  resetToDemoCampaign(opts?: { name?: string }): GameView {
    const demo = createTavernAmbushCampaign();
    this.campaign = opts?.name ? produce(demo, (d) => { d.id = `camp-${Date.now()}`; d.name = opts.name!; }) : demo;
    this.heroId = Object.keys(this.campaign.party)[0] ?? 'hero-maren';
    this.reaction = null;
    this.pendingHit = null;
    this.pendingRoll = null;
    this.speaker = null;
    this.persist('reset_demo', `Loaded campaign ${this.campaign.name}`);
    const emitted = this.emitFrames([]);
    return emitted.view;
  }

  exportCampaignJson(): string {
    return JSON.stringify(this.campaign, null, 2);
  }

  importCampaignJson(raw: unknown): { ok: boolean; error?: string } {
    const parsed = parseCampaign(typeof raw === 'string' ? JSON.parse(raw) : raw);
    if (!parsed.ok) return { ok: false, error: parsed.errors.join('; ') };
    this.campaign = parsed.campaign;
    this.heroId = Object.keys(this.campaign.party)[0] ?? this.heroId;
    this.persist('import_campaign', `Imported campaign ${this.campaign.name}`);
    this.emitFrames([]);
    return { ok: true };
  }

  close(): void {
    this.subscribers.clear();
    this.db.close();
  }
}
