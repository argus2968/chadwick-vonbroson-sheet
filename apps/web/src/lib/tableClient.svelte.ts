/**
 * Reactive Svelte 5 Runes `TableClient` — Dual-Mode Orchestrator for Solo (IndexedDB) & Live WS Multiplayer.
 *
 * - Solo / Offline Mode (`/?mode=solo` or local): backed by `@chadwick/storage/indexeddb` (`chadwick_v2_table`),
 *   runs `dispatchAction` + `projectCampaignForViewer` locally with full Undo/Redo & `.campaign.json` export.
 * - Live Multiplayer Mode (`/play/:room`, `/dm/:room`, `/join/:room`): REST + WebSocket `/ws` with
 *   auto-reconnect, RFC-6902 / snapshot `state:patch`, `dice:broadcast`, `cinema:*`, `prompt:push`, `co_dm:queue`.
 */
import {
  CAMPAIGN_SCHEMA_VERSION,
  createCampaign,
  createTavernAmbushCampaign,
  derivedOf,
  dispatchAction,
  makeDefaultCharacter,
  parseCampaign,
  parseCharacter,
  projectCampaignForViewer,
  rollDiceFormula,
  createInitialDraft,
  draftToForgeSpec,
  forgeCharacter,
  type AbilityKey,
  type ActionActor,
  type SkillKey,
  type Campaign,
  type CampaignCommand,
  type CampaignDomainEvent,
  type CampaignPatch,
  type CampaignView,
  type Character,
  type CombatAttackEvent,
  type CombatCheckEvent,
  type CombatVfxSignature,
  type DamageType,
  type DialogueMood,
  type LightingTemp,
  type PendingAiAction,
  type ProjectedCombatant,
  type ReactionId,
  type RuleWarning,
  type SceneMood,
  type SelfStateId,
  type TablePrompt,
  type ViewerRole,
} from '@chadwick/core';
import {
  DEFAULT_GRAPHICS_PREFS,
  gpuBus,
  setRollOriginFromEl,
  setSceneMoodStem,
  sfx,
  standeeCenterOf,
  centerOf,
  type GraphicsPrefs,
  type ScreenPt,
} from '@chadwick/graphics';
import type { CampaignSummary, HeroVaultRecord } from '@chadwick/storage';
import { IndexedDbCampaignRepository } from '@chadwick/storage/indexeddb';
import chadwickPortrait from '../assets/chadwick-portrait.webp';

export type AppSurface = 'lobby' | 'arena' | 'dm' | 'studio' | 'join';
export type ArenaModeTab = 'combat' | 'explore' | 'social';
export type CodexDrawerId = 'sheet' | 'inventory' | 'spellbook' | 'features' | 'journal' | 'levels' | null;

export interface RoomPublicInfo {
  roomCode: string;
  campaignId?: string;
  campaignName?: string;
  inviteUrl?: string;
  lanUrls?: string[];
  qrSvg?: string;
  party?: Array<{ id: string; name: string; classLabel: string; level: number; claimed?: boolean; portrait?: string | null }>;
}

export interface RoomHostSession {
  roomCode: string;
  gmToken: string;
  mcpBearerToken: string;
  inviteUrl: string;
  lanUrls: string[];
  qrSvg: string;
}

export interface TunnelStatusInfo {
  state: 'stopped' | 'starting' | 'active' | 'unavailable' | 'error';
  url?: string | null;
  lanUrls?: string[];
  installHint?: string;
  qrSvg?: string;
  error?: string;
}

export interface McpConfigBundle {
  stdio?: unknown;
  http?: unknown;
  clients?: {
    claudeDesktop?: unknown;
    claudeCode?: unknown;
    chatgptCodex?: unknown;
    antigravity?: unknown;
    [k: string]: unknown;
  };
}

export interface RollCeremonyState {
  id: string;
  label: string;
  sides: number;
  d20s: number[];
  keptD20: number;
  bonus: number;
  total: number;
  targetAc?: number;
  targetId?: string;
  targetName?: string;
  verdict: 'hit' | 'miss' | 'crit' | 'nat1' | 'pending' | 'save-pass' | 'save-fail';
  stampText?: string | null;
  subText?: string | null;
  damagePopped?: number;
  damageFormula?: string;
  damageType?: DamageType;
  vfxSignature?: CombatVfxSignature;
  chips: Array<{ id: string; label: string; value: number; tone?: 'flat' | 'add'; tooltipKey?: string }>;
  canRollDamageAnyway: boolean;
  isRemote?: boolean;
  ts: number;
}

export interface DamagePopupItem {
  id: string;
  targetId: string;
  amount: number | string;
  damageType?: DamageType;
  isCrit?: boolean;
  isHeal?: boolean;
  x: number;
  y: number;
}

export interface HadesDialogueState {
  id: string;
  speaker: string;
  npcId?: string;
  role?: string;
  species?: string;
  mood: DialogueMood | string;
  text: string;
  portraitUrl?: string | null;
}

export interface SceneBannerState {
  id: string;
  title: string;
  subtitle?: string;
  mood: SceneMood;
  lightingTemp: LightingTemp;
}

export interface WhisperClueState {
  id: string;
  speaker: string;
  mood: DialogueMood | string;
  text: string;
}

export interface RuleWarningItem {
  id: string;
  code: string;
  text: string;
  source?: string;
  severity: 'info' | 'warning';
}

export interface ArenaCardDef {
  id: string;
  name: string;
  kicker: string;
  territory: 'offence' | 'defence' | 'arcane' | 'heal' | 'tempo';
  lane: 'action' | 'bonus' | 'reaction';
  motifHint?: string;
  hitBonus?: number;
  damageFormula?: string;
  damageType?: DamageType;
  rangeText?: string;
  level?: number;
  actionId?: string;
  spellId?: string;
  featureId?: string;
  itemId?: string;
  skillKey?: string;
  saveAbility?: 'STR' | 'DEX' | 'CON' | 'INT' | 'WIS' | 'CHA';
  saveDc?: number;
  tooltipKey?: string;
  spent?: boolean;
  kind: 'attack' | 'spell' | 'feature' | 'item' | 'skill';
}

const ACTIVE_SOLO_KEY = 'chadwick.activeSoloCampaignId.v2';
const FAST_MODE_KEY = 'chadwick.fastMode.v2';
const HOST_SESSION_KEY = 'chadwick.hostSession.v2';
const VAULT_SEEDED_KEY = 'chadwick.heroVaultSeeded.v2';

function applyJsonPatches(target: unknown, patches: readonly CampaignPatch[]): unknown {
  if (!patches.length) return target;
  const root = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
  for (const p of patches) {
    if (!p.path || p.path.length === 0) {
      if (p.op === 'replace' && p.value && typeof p.value === 'object') {
        return JSON.parse(JSON.stringify(p.value));
      }
      continue;
    }
    let cur: unknown = root;
    for (let i = 0; i < p.path.length - 1; i++) {
      const seg = p.path[i]!;
      if (cur && typeof cur === 'object') {
        cur = (cur as Record<string | number, unknown>)[seg];
      } else {
        cur = null;
        break;
      }
    }
    if (!cur || typeof cur !== 'object') continue;
    const last = p.path[p.path.length - 1]!;
    if (Array.isArray(cur) && typeof last === 'number') {
      if (p.op === 'remove') cur.splice(last, 1);
      else if (p.op === 'add') cur.splice(last, 0, p.value);
      else cur[last] = p.value;
    } else {
      const rec = cur as Record<string | number, unknown>;
      if (p.op === 'remove') delete rec[last];
      else rec[last] = p.value;
    }
  }
  return root;
}

function makeUuid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export class TableClient {
  // Routing & Mode
  surface = $state<AppSurface>('lobby');
  isSoloMode = $state<boolean>(false);
  roomCode = $state<string | null>(null);
  token = $state<string | null>(null);
  activeHeroId = $state<string | null>(null);
  wsStatus = $state<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  lastError = $state<string | null>(null);

  // Campaign State (use $state.raw so immutable Immer trees & IndexedDB structuredClone never hit Svelte Proxy errors)
  rawCampaign = $state.raw<Campaign | null>(null);
  campaignView = $state.raw<CampaignView | null>(null);
  savedCampaigns = $state<CampaignSummary[]>([]);
  heroVault = $state<HeroVaultRecord[]>([]);
  pendingAiActions = $state<PendingAiAction[]>([]);

  // Hosting / Tunnel / MCP
  hostSession = $state<RoomHostSession | null>(null);
  tunnelStatus = $state<TunnelStatusInfo>({ state: 'stopped', lanUrls: [] });
  mcpConfig = $state<McpConfigBundle | null>(null);
  joinRoomInfo = $state<RoomPublicInfo | null>(null);

  // Arena UI & Choreography State
  arenaTab = $state<ArenaModeTab>('combat');
  splitSheetOpen = $state<boolean>(false);
  activeCodex = $state<CodexDrawerId>(null);
  levelUpOpen = $state<boolean>(false);
  restOpen = $state<boolean>(false);
  dicePadOpen = $state<boolean>(false);
  chronicleOpen = $state<boolean>(false);
  spotlightOpen = $state<boolean>(false);
  fastMode = $state<boolean>(false);

  targetedEnemyId = $state<string | null>(null);
  rollCeremony = $state<RollCeremonyState | null>(null);
  damagePopups = $state<DamagePopupItem[]>([]);
  critSplash = $state<{ active: boolean; title: string; subtitle?: string }>({ active: false, title: 'CRITICAL HIT!' });
  hadesDialogue = $state<HadesDialogueState | null>(null);
  sceneBanner = $state<SceneBannerState | null>(null);
  whisperClue = $state<WhisperClueState | null>(null);
  ruleWarnings = $state<RuleWarningItem[]>([]);

  // Local Advantage/Mood Overrides (synced to combatant or local UI toggles)
  localAdvActive = $state<boolean>(false);
  localCloakOverride = $state<boolean | null>(null);
  localHiddenOverride = $state<boolean | null>(null);
  localAdvOverride = $state<boolean | null>(null);

  private idb: IndexedDbCampaignRepository | null = null;
  private ws: WebSocket | null = null;
  private wsReconnectTimer: number | null = null;
  private wsRetryCount = 0;
  private wsManualClose = false;
  private seenChronicleIds = new Set<string>();
  private seenAttackEventAt = new Map<string, number>();
  private hasAppliedInitialView = false;
  private lastLocalAttackAt = 0;
  private lastPopupAt = 0;
  private critTimer: number | null = null;
  private sceneTimer: number | null = null;
  private initialized = false;

  readonly graphicsPrefs = $derived<GraphicsPrefs>({
    ...DEFAULT_GRAPHICS_PREFS,
    rollSpeed: this.fastMode ? 'snappy' : 'cinematic',
  });

  readonly viewer = $derived<ViewerRole>(
    this.surface === 'dm'
      ? { role: 'gm' }
      : { role: 'player', ...(this.activeHeroId ? { heroId: this.activeHeroId } : {}) }
  );

  readonly activeHero = $derived.by<Character | null>(() => {
    const view = this.campaignView;
    if (!view) return null;
    if (this.activeHeroId && view.party[this.activeHeroId]) {
      return view.party[this.activeHeroId]!;
    }
    const entries = Object.entries(view.party);
    return entries.length > 0 ? entries[0]![1] : null;
  });

  readonly activeHeroKey = $derived.by<string | null>(() => {
    const view = this.campaignView;
    if (!view) return null;
    if (this.activeHeroId && view.party[this.activeHeroId]) return this.activeHeroId;
    const keys = Object.keys(view.party);
    return keys[0] ?? null;
  });

  readonly activeHeroCombatant = $derived.by<ProjectedCombatant | null>(() => {
    const view = this.campaignView;
    const heroKey = this.activeHeroKey;
    if (!view?.encounter) return null;
    const list = Object.values(view.encounter.combatants);
    return (
      list.find((c) => c.characterId === heroKey || c.id === heroKey) ??
      list.find((c) => c.side === 'party' || c.kind === 'pc') ??
      null
    );
  });

  readonly activeScene = $derived.by(() => {
    const view = this.campaignView;
    if (!view) return null;
    return view.scenes[view.activeSceneId] ?? Object.values(view.scenes)[0] ?? null;
  });

  readonly visibleEnemies = $derived.by<ProjectedCombatant[]>(() => {
    const enc = this.campaignView?.encounter;
    if (!enc) return [];
    return Object.values(enc.combatants).filter((c) => c.side !== 'party' && c.kind !== 'pc');
  });

  readonly visiblePartyCombatants = $derived.by<ProjectedCombatant[]>(() => {
    const enc = this.campaignView?.encounter;
    if (!enc) return [];
    return Object.values(enc.combatants).filter((c) => c.side === 'party' || c.kind === 'pc');
  });

  readonly openPrompts = $derived.by<TablePrompt[]>(() => {
    const prompts = this.campaignView?.pendingPrompts ?? [];
    const heroId = this.activeHeroKey;
    return prompts.filter((p) => {
      if (p.status !== 'open') return false;
      if (this.surface === 'dm') return true;
      if (p.privateToTargets && heroId && p.targetHeroIds.length > 0) {
        if (!p.targetHeroIds.includes(heroId)) return false;
      }
      return true;
    });
  });

  readonly activeReactionPrompt = $derived.by<TablePrompt | null>(() => {
    const heroId = this.activeHeroKey;
    return (
      this.openPrompts.find((p) => {
        if (p.kind === 'incoming_attack') return true;
        return p.eligibleReactions.some((r) => !heroId || !r.heroId || r.heroId === heroId || r.eligible);
      }) ?? null
    );
  });

  readonly activeActionPrompt = $derived.by<TablePrompt | null>(() => {
    return this.openPrompts.find((p) => p.kind !== 'incoming_attack') ?? null;
  });

  readonly stageMoodFlags = $derived.by(() => {
    const mood = this.campaignView?.stageMood;
    const combatant = this.activeHeroCombatant;
    const hero = this.activeHero;
    const serverUnseen = Boolean(mood?.unseen || combatant?.hidden || hero?.combat?.selfStates?.includes('hidden'));
    const unseen = this.localHiddenOverride ?? serverUnseen;
    const hpCur =
      combatant?.hpView.mode === 'exact'
        ? combatant.hpView.cur
        : hero?.vitals.hp ?? 10;
    const hpMax =
      combatant?.hpView.mode === 'exact'
        ? Math.max(1, combatant.hpView.max)
        : Math.max(1, hero?.vitals.maxHp ?? 10);
    const low = Boolean(mood?.bloodied || mood?.critical || mood?.atZero || hpCur <= Math.floor(hpMax / 4));
    const serverCloak = Boolean(mood?.displaced || combatant?.displaced || hero?.combat?.cloakOn);
    const cloak = this.localCloakOverride ?? serverCloak;
    const serverAdv = Boolean(
      this.localAdvActive ||
        mood?.advantage ||
        hero?.combat?.selfStates?.includes('steady-aim') ||
        hero?.combat?.selfStates?.includes('hidden'),
    );
    const adv = this.localAdvOverride ?? serverAdv;
    const conc = Boolean(mood?.concentrating || combatant?.concentration || hero?.combat?.concentration);
    return {
      unseen,
      low,
      adv,
      cloak,
      conc,
      flying: Boolean(mood?.flying),
      blessed: Boolean(mood?.blessed),
      sceneMood: mood?.sceneMood ?? this.activeScene?.mood ?? 'combat',
      lightingTemp: mood?.lightingTemp ?? this.activeScene?.lightingTemp ?? 'warm',
    };
  });

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.fastMode = localStorage.getItem(FAST_MODE_KEY) === 'true';
        const savedHost = localStorage.getItem(HOST_SESSION_KEY);
        if (savedHost) {
          this.hostSession = JSON.parse(savedHost) as RoomHostSession;
        }
      } catch {
        /* ignore storage errors */
      }
      try {
        const url = new URL(window.location.href);
        const path = url.pathname.replace(/\/+$/, '') || '/';
        this.isSoloMode = url.searchParams.get('mode') === 'solo';
        const playMatch = /^\/play\/([^/]+)$/.exec(path);
        const dmMatch = /^\/dm\/([^/]+)$/.exec(path);
        const joinMatch = /^\/join\/([^/]+)$/.exec(path);
        if (playMatch) {
          this.surface = 'arena';
          this.roomCode = decodeURIComponent(playMatch[1]!);
          this.token = url.searchParams.get('token');
          this.activeHeroId = url.searchParams.get('heroId');
          if (this.roomCode && this.token && !this.isSoloMode) {
            this.connectWs({
              roomCode: this.roomCode,
              token: this.token,
              heroId: this.activeHeroId ?? undefined,
            });
          }
        } else if (dmMatch) {
          this.surface = 'dm';
          this.roomCode = decodeURIComponent(dmMatch[1]!);
          this.token = url.searchParams.get('token');
          this.activeHeroId = null;
          if (this.roomCode && this.token && !this.isSoloMode) {
            this.connectWs({ roomCode: this.roomCode, token: this.token });
          }
        } else if (joinMatch) {
          this.surface = 'join';
          this.roomCode = decodeURIComponent(joinMatch[1]!);
        } else if (path === '/studio') {
          this.surface = 'studio';
        }
      } catch {
        /* ignore invalid location */
      }
    }
  }

  private getIdb(): IndexedDbCampaignRepository | null {
    if (typeof indexedDB === 'undefined') return null;
    if (!this.idb) {
      this.idb = new IndexedDbCampaignRepository();
    }
    return this.idb;
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    if (typeof window === 'undefined') return;

    window.addEventListener('popstate', () => {
      void this.syncFromLocation();
    });

    await Promise.all([this.syncFromLocation(), this.refreshCatalogs()]);
  }

  async refreshCatalogs(): Promise<void> {
    const idb = this.getIdb();
    if (idb) {
      try {
        this.savedCampaigns = await idb.listCampaigns();
        let heroes = await idb.listHeroes();
        const deletedFlag =
          typeof localStorage !== 'undefined' && localStorage.getItem(VAULT_SEEDED_KEY) === 'deleted';
        if (!deletedFlag && !heroes.some((h) => h.id === 'chadwick')) {
          const chadwick = makeDefaultCharacter();
          chadwick.identity = { ...chadwick.identity, portrait: chadwickPortrait };
          await idb.saveHero('chadwick', chadwick);
          if (typeof localStorage !== 'undefined') {
            try {
              localStorage.setItem(VAULT_SEEDED_KEY, 'seeded');
            } catch {
              /* ignore */
            }
          }
          heroes = await idb.listHeroes();
        }
        this.heroVault = heroes;
      } catch {
        /* ignore IDB init hiccups */
      }
    }
    if (!this.isSoloMode && typeof fetch !== 'undefined') {
      try {
        const res = await fetch('/api/tunnel/status');
        if (res.ok) {
          this.tunnelStatus = (await res.json()) as TunnelStatusInfo;
        }
      } catch {
        /* offline */
      }
    }
  }

  async syncFromLocation(): Promise<void> {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const modeParam = url.searchParams.get('mode');
    this.isSoloMode = modeParam === 'solo';

    const playMatch = /^\/play\/([^/]+)$/.exec(path);
    const dmMatch = /^\/dm\/([^/]+)$/.exec(path);
    const joinMatch = /^\/join\/([^/]+)$/.exec(path);

    if (playMatch) {
      const code = decodeURIComponent(playMatch[1]!);
      const tok = url.searchParams.get('token');
      const hid = url.searchParams.get('heroId');
      const alreadyConnected =
        this.ws &&
        (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) &&
        this.roomCode === code &&
        this.token === tok;
      this.surface = 'arena';
      this.roomCode = code;
      this.token = tok;
      this.activeHeroId = hid;
      if (tok && !alreadyConnected) {
        this.connectWs({ roomCode: code, token: tok, heroId: hid ?? undefined });
      }
      return;
    }

    if (dmMatch) {
      const code = decodeURIComponent(dmMatch[1]!);
      const tok = url.searchParams.get('token');
      const alreadyConnected =
        this.ws &&
        (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) &&
        this.roomCode === code &&
        this.token === tok;
      this.surface = 'dm';
      this.roomCode = code;
      this.token = tok;
      this.activeHeroId = null;
      if (tok && !alreadyConnected) {
        this.connectWs({ roomCode: code, token: tok });
      }
      return;
    }

    if (joinMatch) {
      const code = decodeURIComponent(joinMatch[1]!);
      this.surface = 'join';
      this.roomCode = code;
      await this.fetchRoomPublicInfo(code);
      return;
    }

    if (path === '/studio') {
      this.surface = 'studio';
      return;
    }

    // Root `/`: if `?mode=solo` and an active solo campaign exists in IndexedDB, restore it cleanly!
    if (this.isSoloMode) {
      const savedId = this.getActiveSoloCampaignId();
      if (savedId) {
        const loaded = await this.loadSoloCampaignById(savedId);
        if (loaded) {
          this.surface = 'arena';
          return;
        }
      }
    }

    this.surface = 'lobby';
  }

  private getActiveSoloCampaignId(): string | null {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_SOLO_KEY) : null;
    } catch {
      return null;
    }
  }

  private setActiveSoloCampaignId(id: string | null): void {
    try {
      if (typeof localStorage === 'undefined') return;
      if (id) localStorage.setItem(ACTIVE_SOLO_KEY, id);
      else localStorage.removeItem(ACTIVE_SOLO_KEY);
    } catch {
      /* ignore */
    }
  }

  navigate(path: string, opts?: { replace?: boolean }): void {
    if (typeof window === 'undefined') return;
    if (opts?.replace) {
      window.history.replaceState({}, '', path);
    } else {
      window.history.pushState({}, '', path);
    }
    void this.syncFromLocation();
  }

  openLobby(): void {
    this.disconnectWs();
    this.setActiveSoloCampaignId(null);
    this.surface = 'lobby';
    if (typeof window !== 'undefined') {
      const suffix = this.isSoloMode ? '/?mode=solo' : '/';
      window.history.pushState({}, '', suffix);
    }
  }

  openStudio(): void {
    this.surface = 'studio';
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', this.isSoloMode ? '/studio?mode=solo' : '/studio');
    }
  }

  selectActiveHero(heroId: string): void {
    const party = this.campaignView?.party;
    if (!party || !party[heroId]) return;
    this.activeHeroId = heroId;
    this.localCloakOverride = null;
    this.localHiddenOverride = null;
    this.localAdvOverride = null;
  }

  cycleActiveHero(delta = 1): void {
    const party = this.campaignView?.party;
    if (!party) return;
    const keys = Object.keys(party);
    if (keys.length <= 1) return;
    const current = this.activeHeroKey;
    const idx = current ? keys.indexOf(current) : 0;
    const nextIdx = (Math.max(0, idx) + delta + keys.length) % keys.length;
    const nextId = keys[nextIdx];
    if (!nextId) return;
    this.activeHeroId = nextId;
    this.localCloakOverride = null;
    this.localHiddenOverride = null;
  }

  setFastMode(enabled: boolean): void {
    this.fastMode = enabled;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(FAST_MODE_KEY, enabled ? 'true' : 'false');
      }
    } catch {
      /* ignore */
    }
  }

  private updateFromRawCampaign(campaign: Campaign, viewerRole?: ViewerRole): void {
    this.rawCampaign = campaign;
    const heroKeys = Object.keys(campaign.party ?? {});
    if (!this.activeHeroId && viewerRole?.role !== 'gm') {
      this.activeHeroId = heroKeys[0] ?? null;
    }
    const role: ViewerRole = viewerRole ?? this.viewer;
    const view = projectCampaignForViewer(campaign, role);
    this.applyCampaignView(view);
  }

  private applyCampaignView(rawView: CampaignView): void {
    const suppressInitialBeats = !this.hasAppliedInitialView;
    const view: CampaignView = rawView.encounter?.combatants
      ? {
          ...rawView,
          encounter: {
            ...rawView.encounter,
            combatants: Object.fromEntries(
              Object.entries(rawView.encounter.combatants).map(([id, c]) => [
                id,
                c.ac === undefined ? { ...c, ac: null } : c,
              ]),
            ),
          },
        }
      : rawView;
    this.campaignView = view;
    if (view.viewer.role === 'player' && view.viewer.heroId && !this.activeHeroId) {
      this.activeHeroId = view.viewer.heroId;
    } else if (!this.activeHeroId && view.viewer.role === 'player') {
      this.activeHeroId = Object.keys(view.party ?? {})[0] ?? null;
    }
    if (view.pendingAiActions) {
      this.pendingAiActions = view.pendingAiActions;
    }
    if (view.stageMood?.sceneMood) {
      setSceneMoodStem(view.stageMood.sceneMood);
    }
    const hid =
      (view.viewer.role === 'player' && view.viewer.heroId ? view.viewer.heroId : null) ??
      this.activeHeroId ??
      Object.keys(view.party ?? {})[0];
    const h = hid ? view.party[hid] : undefined;
    const cList = Object.values(view.encounter?.combatants ?? {});
    const hc = cList.find((c) => c.characterId === hid || c.id === hid);
    if (this.localCloakOverride !== null) {
      const serverCloak = Boolean(view.stageMood?.displaced || hc?.displaced || h?.combat?.cloakOn);
      if (serverCloak === this.localCloakOverride) {
        this.localCloakOverride = null;
      }
    }
    if (this.localHiddenOverride !== null) {
      const serverHidden = Boolean(view.stageMood?.unseen || hc?.hidden || h?.combat?.selfStates?.includes('hidden'));
      if (serverHidden === this.localHiddenOverride) {
        this.localHiddenOverride = null;
      }
    }
    if (this.localAdvOverride !== null) {
      const serverAdv = Boolean(
        view.stageMood?.advantage ||
          h?.combat?.selfStates?.includes('steady-aim') ||
          h?.combat?.selfStates?.includes('hidden'),
      );
      if (serverAdv === this.localAdvOverride) {
        this.localAdvOverride = null;
      }
    }
    // Check for newly arrived visible chronicle entries (dialogue / whisper / scene shift)
    for (const entry of view.chronicle ?? []) {
      if (this.seenChronicleIds.has(entry.id)) continue;
      this.seenChronicleIds.add(entry.id);
      const isHistoricSeed =
        suppressInitialBeats &&
        (entry.at <= (view.createdAt ?? 0) + 1000 || Date.now() - entry.at > 15_000);
      if (isHistoricSeed) continue; // don't auto-pop historic beats on initial load, but DO pop fresh live narrations!
      if (entry.kind === 'npc_dialogue' && entry.visibility === 'party') {
        this.showHadesDialogue({
          id: entry.id,
          speaker: (entry.speaker ?? '').trim() || 'Narrator',
          npcId: entry.npcId,
          mood: entry.mood ?? 'calm',
          text: entry.text,
        });
      } else if (entry.kind === 'whisper') {
        this.whisperClue = {
          id: entry.id,
          speaker: (entry.speaker ?? '').trim() || 'Whisper',
          mood: entry.mood ?? 'secretive',
          text: entry.text,
        };
      } else if (entry.kind === 'scene_shift') {
        const sceneTitle =
          (entry.speaker ?? '').trim() ||
          view.scenes[view.activeSceneId]?.title?.trim() ||
          entry.text.trim() ||
          'Scene';
        this.showSceneBanner({
          id: entry.id,
          title: sceneTitle,
          subtitle: entry.text && entry.text.trim() !== sceneTitle ? entry.text : undefined,
          mood: view.stageMood?.sceneMood ?? 'tense',
          lightingTemp: view.stageMood?.lightingTemp ?? 'warm',
        });
      }
    }
    this.hasAppliedInitialView = true;
    // Keep targeted enemy valid
    const enemies = Object.values(view.encounter?.combatants ?? {}).filter((c) => c.side !== 'party' && c.kind !== 'pc');
    if (enemies.length > 0 && (!this.targetedEnemyId || !enemies.some((e) => e.id === this.targetedEnemyId))) {
      this.targetedEnemyId = enemies[0]!.id;
    }
  }

  async loadSoloCampaignById(id: string): Promise<boolean> {
    const idb = this.getIdb();
    if (!idb) return false;
    try {
      const camp = await idb.getCampaign(id);
      if (!camp) return false;
      this.seenChronicleIds.clear();
      this.hasAppliedInitialView = false;
      this.isSoloMode = true;
      this.activeHeroId = Object.keys(camp.party ?? {})[0] ?? null;
      this.updateFromRawCampaign(camp, { role: 'player', ...(this.activeHeroId ? { heroId: this.activeHeroId } : {}) });
      this.setActiveSoloCampaignId(camp.id);
      return true;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  async launchTavernAmbush(opts?: { targetSurface?: 'arena' | 'dm'; forceSolo?: boolean }): Promise<void> {
    const target = opts?.targetSurface ?? 'arena';
    const useSolo = opts?.forceSolo ?? this.isSoloMode;

    if (!useSolo && typeof fetch !== 'undefined') {
      try {
        const demoRes = await fetch('/api/campaigns/demo', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Tavern Ambush — The Gilded Anchor' }),
        });
        if (demoRes.ok) {
          const demoJson = (await demoRes.json()) as {
            campaign?: Campaign;
            room?: RoomHostSession;
            roomCode?: string;
            gmToken?: string;
            mcpBearerToken?: string;
          };
          const camp = demoJson.campaign ?? (demoJson as unknown as Campaign);
          let room: RoomHostSession | null = demoJson.room ?? (demoJson.roomCode && demoJson.gmToken
            ? {
                roomCode: demoJson.roomCode,
                gmToken: demoJson.gmToken,
                mcpBearerToken: demoJson.mcpBearerToken ?? '',
                inviteUrl: `${window.location.origin}/join/${demoJson.roomCode}`,
                lanUrls: [],
                qrSvg: '',
              }
            : null);

          if (!room && camp?.id) {
            const roomRes = await fetch('/api/rooms', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ campaignId: camp.id }),
            });
            if (roomRes.ok) {
              room = (await roomRes.json()) as RoomHostSession;
            }
          }

          if (room && camp?.id) {
            this.saveHostSession(room);
            this.seenChronicleIds.clear();
            this.hasAppliedInitialView = false;
            if (target === 'dm') {
              this.updateFromRawCampaign(camp, { role: 'gm' });
              const dmUrl = `/dm/${encodeURIComponent(room.roomCode)}?token=${encodeURIComponent(room.gmToken)}`;
              this.navigate(dmUrl);
              return;
            }
            const firstHeroId = Object.keys(camp.party ?? {})[0];
            if (firstHeroId) {
              const joinRes = await fetch(`/api/rooms/${encodeURIComponent(room.roomCode)}/join`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ playerName: 'Hero 1', heroId: firstHeroId }),
              });
              if (joinRes.ok) {
                const j = (await joinRes.json()) as { seatCode?: string; token?: string; heroId?: string };
                const seatTok = j.seatCode ?? j.token ?? room.gmToken;
                const hid = j.heroId ?? firstHeroId;
                this.activeHeroId = hid;
                this.updateFromRawCampaign(camp, { role: 'player', heroId: hid });
                this.navigate(
                  `/play/${encodeURIComponent(room.roomCode)}?token=${encodeURIComponent(seatTok)}&heroId=${encodeURIComponent(hid)}`,
                );
                return;
              }
            }
          }
        }
      } catch {
        /* fallback cleanly to IndexedDB solo mode */
      }
    }

    // Solo IndexedDB Tavern Ambush
    const campaign = createTavernAmbushCampaign({
      now: Date.now(),
      campaignId: `camp-tavern-${Date.now().toString(36)}`,
    });
    const idb = this.getIdb();
    if (idb) {
      await idb.saveCampaign(campaign);
      this.savedCampaigns = await idb.listCampaigns();
    }
    this.isSoloMode = true;
    this.seenChronicleIds.clear();
    this.hasAppliedInitialView = false;
    this.activeHeroId = Object.keys(campaign.party)[0] ?? null;
    this.setActiveSoloCampaignId(campaign.id);
    this.surface = target;
    this.updateFromRawCampaign(
      campaign,
      target === 'dm' ? { role: 'gm' } : { role: 'player', ...(this.activeHeroId ? { heroId: this.activeHeroId } : {}) },
    );
  }

  async launchChadwickSolo(): Promise<void> {
    const base = createTavernAmbushCampaign({
      now: Date.now(),
      campaignId: `camp-chadwick-${Date.now().toString(36)}`,
    });
    const chadwick = makeDefaultCharacter();
    chadwick.identity = { ...chadwick.identity, portrait: chadwickPortrait };
    const outcome = dispatchAction(base, { role: 'gm', name: 'Solo Table' }, {
      type: 'party:add_hero',
      heroId: 'chadwick',
      character: chadwick,
      addToEncounter: true,
    });
    const campaign = outcome.ok ? outcome.campaign : base;
    const idb = this.getIdb();
    if (idb) {
      await idb.saveCampaign(campaign);
      this.savedCampaigns = await idb.listCampaigns();
    }
    this.isSoloMode = true;
    this.seenChronicleIds.clear();
    this.hasAppliedInitialView = false;
    this.activeHeroId = campaign.party['chadwick'] ? 'chadwick' : Object.keys(campaign.party)[0] ?? null;
    this.setActiveSoloCampaignId(campaign.id);
    this.surface = 'arena';
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/?mode=solo');
    }
    this.updateFromRawCampaign(campaign, {
      role: 'player',
      ...(this.activeHeroId ? { heroId: this.activeHeroId } : {}),
    });
  }

  async createNewCampaign(name: string): Promise<void> {
    const cleanName = name.trim() || 'Waterdeep Chronicles';
    const hero = makeDefaultCharacter();
    const heroId = 'hero-chadwick';

    if (!this.isSoloMode && typeof fetch !== 'undefined') {
      try {
        const res = await fetch('/api/campaigns', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: cleanName, party: { [heroId]: hero } }),
        });
        if (res.ok) {
          const data = (await res.json()) as { campaign?: Campaign; id?: string };
          const camp = data.campaign ?? (data as unknown as Campaign);
          const roomRes = await fetch('/api/rooms', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ campaignId: camp.id }),
          });
          if (roomRes.ok) {
            const room = (await roomRes.json()) as RoomHostSession;
            this.saveHostSession(room);
            const joinRes = await fetch(`/api/rooms/${encodeURIComponent(room.roomCode)}/join`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ playerName: hero.identity.name, heroId }),
            });
            if (joinRes.ok) {
              const j = (await joinRes.json()) as { seatCode?: string; token?: string };
              const seatTok = j.seatCode ?? j.token ?? room.gmToken;
              this.navigate(
                `/play/${encodeURIComponent(room.roomCode)}?token=${encodeURIComponent(seatTok)}&heroId=${encodeURIComponent(heroId)}`,
              );
              return;
            }
          }
        }
      } catch {
        /* fallback to solo IDB */
      }
    }

    const campaign = createCampaign({
      id: `camp-${Date.now().toString(36)}`,
      name: cleanName,
      party: { [heroId]: hero },
    });
    const idb = this.getIdb();
    if (idb) {
      await idb.saveCampaign(campaign);
      this.savedCampaigns = await idb.listCampaigns();
    }
    this.isSoloMode = true;
    this.seenChronicleIds.clear();
    this.activeHeroId = heroId;
    this.setActiveSoloCampaignId(campaign.id);
    this.surface = 'arena';
    this.updateFromRawCampaign(campaign, { role: 'player', heroId });
  }

  async continueLastCampaign(): Promise<void> {
    if (this.savedCampaigns.length > 0) {
      const ok = await this.loadSoloCampaignById(this.savedCampaigns[0]!.id);
      if (ok) {
        this.surface = 'arena';
        return;
      }
    }
    if (!this.isSoloMode && typeof fetch !== 'undefined') {
      try {
        const res = await fetch('/api/campaigns');
        if (res.ok) {
          const body = (await res.json()) as { campaigns?: Array<{ id: string }> };
          const first = body.campaigns?.[0];
          if (first) {
            const roomRes = await fetch('/api/rooms', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ campaignId: first.id }),
            });
            if (roomRes.ok) {
              const room = (await roomRes.json()) as RoomHostSession;
              this.saveHostSession(room);
              this.navigate(`/dm/${encodeURIComponent(room.roomCode)}?token=${encodeURIComponent(room.gmToken)}`);
              return;
            }
          }
        }
      } catch {
        /* ignore */
      }
    }
    await this.launchTavernAmbush();
  }

  async importCampaignBundle(rawJson: string): Promise<boolean> {
    try {
      const parsedJson = JSON.parse(rawJson) as { campaign?: unknown };
      const candidate = parsedJson.campaign ?? parsedJson;
      const parsed = parseCampaign(candidate);
      if (!parsed.ok) {
        this.pushWarning({ code: 'import-invalid', text: parsed.errors.join('; '), severity: 'warning' });
        return false;
      }
      const idb = this.getIdb();
      if (idb) {
        await idb.saveCampaign(parsed.campaign);
        this.savedCampaigns = await idb.listCampaigns();
      }
      this.isSoloMode = true;
      this.seenChronicleIds.clear();
      this.activeHeroId = Object.keys(parsed.campaign.party)[0] ?? null;
      this.setActiveSoloCampaignId(parsed.campaign.id);
      this.surface = 'arena';
      this.updateFromRawCampaign(parsed.campaign, { role: 'player', ...(this.activeHeroId ? { heroId: this.activeHeroId } : {}) });
      return true;
    } catch (err) {
      this.pushWarning({ code: 'import-parse', text: err instanceof Error ? err.message : 'Invalid JSON', severity: 'warning' });
      return false;
    }
  }

  exportCampaignJson(): void {
    const camp = this.rawCampaign ?? this.campaignView;
    if (!camp || typeof document === 'undefined') return;
    const bundle = {
      kind: 'chadwick-campaign-bundle',
      schemaVersion: CAMPAIGN_SCHEMA_VERSION,
      exportedAt: Date.now(),
      campaign: camp,
    };
    const json = JSON.stringify(bundle, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (camp.name || 'campaign').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chadwick-campaign';
    a.href = url;
    a.download = `${slug}.campaign.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------------------------------------------------------------------------
  // Host / Room / Tunnel / MCP API Helpers
  // ---------------------------------------------------------------------------

  private saveHostSession(room: RoomHostSession): void {
    this.hostSession = room;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(HOST_SESSION_KEY, JSON.stringify(room));
      }
    } catch {
      /* ignore */
    }
  }

  async ensureHostRoom(): Promise<RoomHostSession | null> {
    if (this.hostSession?.roomCode && this.hostSession?.gmToken) return this.hostSession;
    if (typeof fetch === 'undefined') return null;
    try {
      const demoRes = await fetch('/api/campaigns/demo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!demoRes.ok) return null;
      const demoJson = (await demoRes.json()) as { campaign?: Campaign; room?: RoomHostSession };
      if (demoJson.room?.roomCode && demoJson.room?.gmToken) {
        this.saveHostSession(demoJson.room);
        return demoJson.room;
      }
      const campId = demoJson.campaign?.id;
      if (!campId) return null;
      const roomRes = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ campaignId: campId }),
      });
      if (!roomRes.ok) return null;
      const room = (await roomRes.json()) as RoomHostSession;
      this.saveHostSession(room);
      return room;
    } catch {
      return null;
    }
  }

  async fetchRoomPublicInfo(code: string): Promise<RoomPublicInfo | null> {
    if (typeof fetch === 'undefined') return null;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
      if (!res.ok) {
        this.joinRoomInfo = null;
        return null;
      }
      const info = (await res.json()) as RoomPublicInfo;
      this.joinRoomInfo = info;
      return info;
    } catch {
      this.joinRoomInfo = null;
      return null;
    }
  }

  async joinRoom(opts: {
    roomCode: string;
    playerName: string;
    heroId?: string;
    importRawText?: string;
  }): Promise<boolean> {
    if (typeof fetch === 'undefined') return false;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(opts.roomCode)}/join`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          playerName: opts.playerName || 'Traveler',
          ...(opts.heroId ? { heroId: opts.heroId } : {}),
          ...(opts.importRawText ? { importRawText: opts.importRawText } : {}),
        }),
      });
      if (!res.ok) {
        this.lastError = `Join failed (${res.status})`;
        return false;
      }
      const data = (await res.json()) as { seatCode?: string; token?: string; heroId?: string };
      const seatTok = data.seatCode ?? data.token;
      if (!seatTok) return false;
      const hid = data.heroId ?? opts.heroId ?? '';
      this.navigate(
        `/play/${encodeURIComponent(opts.roomCode)}?token=${encodeURIComponent(seatTok)}${hid ? `&heroId=${encodeURIComponent(hid)}` : ''}`,
      );
      return true;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  async startTunnel(): Promise<TunnelStatusInfo> {
    const room = await this.ensureHostRoom();
    if (!room || typeof fetch === 'undefined') {
      this.tunnelStatus = { state: 'unavailable', lanUrls: [] };
      return this.tunnelStatus;
    }
    this.tunnelStatus = { ...this.tunnelStatus, state: 'starting' };
    try {
      const res = await fetch('/api/tunnel/start', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${room.gmToken}`,
        },
        body: JSON.stringify({ roomCode: room.roomCode }),
      });
      const json = (await res.json()) as TunnelStatusInfo;
      this.tunnelStatus = json;
      if (json.url && room) {
        this.saveHostSession({
          ...room,
          inviteUrl: `${json.url.replace(/\/$/, '')}/join/${room.roomCode}`,
          ...(json.qrSvg ? { qrSvg: json.qrSvg } : {}),
        });
      }
      return json;
    } catch (err) {
      this.tunnelStatus = { state: 'error', error: err instanceof Error ? err.message : String(err) };
      return this.tunnelStatus;
    }
  }

  async stopTunnel(): Promise<void> {
    const room = this.hostSession;
    if (!room || typeof fetch === 'undefined') return;
    try {
      const res = await fetch('/api/tunnel/stop', {
        method: 'POST',
        headers: { Authorization: `Bearer ${room.gmToken}` },
      });
      if (res.ok) {
        this.tunnelStatus = (await res.json()) as TunnelStatusInfo;
      } else {
        this.tunnelStatus = { state: 'stopped', lanUrls: [] };
      }
    } catch {
      this.tunnelStatus = { state: 'stopped', lanUrls: [] };
    }
  }

  async loadMcpConfig(): Promise<McpConfigBundle> {
    const room = await this.ensureHostRoom();
    if (room?.gmToken && typeof fetch !== 'undefined') {
      try {
        const res = await fetch(`/api/mcp/config?roomCode=${encodeURIComponent(room.roomCode)}`, {
          headers: { Authorization: `Bearer ${room.gmToken}` },
        });
        if (res.ok) {
          const cfg = (await res.json()) as McpConfigBundle;
          this.mcpConfig = cfg;
          return cfg;
        }
      } catch {
        /* fallback below */
      }
    }
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:4173';
    const tok = room?.mcpBearerToken || '<MCP_BEARER_TOKEN>';
    const fallback: McpConfigBundle = {
      stdio: {
        command: 'node',
        args: ['packages/mcp/dist/stdio.js', '--server-url', baseUrl, '--token', tok],
      },
      http: {
        url: `${baseUrl}/mcp`,
        headers: { Authorization: `Bearer ${tok}` },
      },
      clients: {
        claudeDesktop: {
          mcpServers: {
            chadwick: {
              command: 'node',
              args: ['packages/mcp/dist/stdio.js', '--server-url', baseUrl, '--token', tok],
            },
          },
        },
        claudeCode: `claude mcp add --transport http chadwick ${baseUrl}/mcp --header "Authorization: Bearer ${tok}"`,
        chatgptCodex: {
          type: 'streamable-http',
          url: `${baseUrl}/mcp`,
          bearerToken: tok,
        },
        antigravity: {
          mcpServers: {
            chadwick: {
              serverUrl: `${baseUrl}/mcp`,
              headers: { Authorization: `Bearer ${tok}` },
            },
          },
        },
      },
    };
    this.mcpConfig = fallback;
    return fallback;
  }

  // ---------------------------------------------------------------------------
  // Hero Vault Helpers
  // ---------------------------------------------------------------------------

  async importHeroToVault(rawText: string): Promise<HeroVaultRecord | null> {
    try {
      const json = JSON.parse(rawText);
      const res = parseCharacter(json);
      if (!res.ok) {
        this.pushWarning({ code: 'hero-import', text: res.errors.join('; '), severity: 'warning' });
        return null;
      }
      const id = makeUuid('hero');
      const idb = this.getIdb();
      if (idb) {
        await idb.saveHero(id, res.character);
        this.heroVault = await idb.listHeroes();
      }
      return this.heroVault.find((h) => h.id === id) ?? null;
    } catch {
      const draft = createInitialDraft();
      const ch = forgeCharacter(draftToForgeSpec(draft));
      const id = makeUuid('hero');
      const idb = this.getIdb();
      if (idb) {
        await idb.saveHero(id, ch);
        this.heroVault = await idb.listHeroes();
      }
      return null;
    }
  }

  async deleteHeroFromVault(id: string): Promise<void> {
    const idb = this.getIdb();
    if (!idb) return;
    await idb.deleteHero(id);
    if (id === 'chadwick' && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(VAULT_SEEDED_KEY, 'deleted');
      } catch {
        /* ignore */
      }
    }
    this.heroVault = await idb.listHeroes();
  }

  // ---------------------------------------------------------------------------
  // WebSocket Multiplayer Client
  // ---------------------------------------------------------------------------

  connectWs(opts: { roomCode: string; token: string; heroId?: string }): void {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    this.disconnectWs();
    this.wsManualClose = false;
    this.wsStatus = 'connecting';

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws?room=${encodeURIComponent(opts.roomCode)}&token=${encodeURIComponent(
      opts.token,
    )}${opts.heroId ? `&heroId=${encodeURIComponent(opts.heroId)}` : ''}`;

    const socket = new WebSocket(wsUrl);
    this.ws = socket;

    socket.addEventListener('open', () => {
      this.wsStatus = 'connected';
      this.wsRetryCount = 0;
    });

    socket.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        this.handleWsFrame(msg);
      } catch {
        /* ignore malformed frame */
      }
    });

    socket.addEventListener('close', () => {
      this.wsStatus = 'disconnected';
      if (!this.wsManualClose && this.roomCode && this.token) {
        const delay = Math.min(4000, 450 * Math.pow(2, this.wsRetryCount));
        this.wsRetryCount++;
        this.wsReconnectTimer = window.setTimeout(() => {
          if (this.roomCode && this.token) {
            this.connectWs({
              roomCode: this.roomCode,
              token: this.token,
              heroId: this.activeHeroId ?? undefined,
            });
          }
        }, delay);
      }
    });

    socket.addEventListener('error', () => {
      this.wsStatus = 'error';
    });
  }

  disconnectWs(): void {
    this.wsManualClose = true;
    if (this.wsReconnectTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    this.wsStatus = 'disconnected';
  }

  private handleWsFrame(msg: Record<string, unknown>): void {
    const type = String(msg.type ?? '');
    if (type === 'state:full') {
      const camp = (msg.campaign ?? msg.view ?? msg.state) as CampaignView | undefined;
      if (camp) {
        if (!this.campaignView || camp.id !== this.campaignView.id) {
          this.seenChronicleIds.clear();
          this.hasAppliedInitialView = false;
        }
        this.applyCampaignView(camp);
      }
      return;
    }

    if (type === 'state:patch') {
      const nextSnapshot = (msg.campaign ?? msg.state) as CampaignView | undefined;
      const patchList = (msg.patches ?? msg.patch) as CampaignPatch[] | undefined;
      if (nextSnapshot && typeof nextSnapshot === 'object') {
        this.applyCampaignView(nextSnapshot);
      } else if (Array.isArray(patchList) && this.campaignView) {
        const next = applyJsonPatches(this.campaignView, patchList) as CampaignView;
        this.applyCampaignView(next);
      }
      if (Array.isArray(msg.events)) {
        this.processDomainEvents(msg.events as CampaignDomainEvent[]);
      }
      if (Array.isArray(msg.warnings)) {
        for (const w of msg.warnings as RuleWarning[]) {
          this.pushWarning(w);
        }
      }
      return;
    }

    if (type === 'dice:broadcast') {
      const ev = (msg.event ?? msg.payload) as (Record<string, unknown> & { kind?: string }) | undefined;
      if (ev && typeof ev === 'object' && ev.kind === 'combat:attack') {
        this.handleAttackEvent(ev as unknown as CombatAttackEvent);
        return;
      }

      if (ev && typeof ev === 'object' && ev.kind === 'combat:damage') {
        if (Date.now() - this.lastPopupAt > 250) {
          const targetId = String(ev.targetId ?? '');
          const dmg = typeof ev.damagePopped === 'number' ? ev.damagePopped : Number(ev.damagePopped ?? 0);
          if (targetId && dmg > 0) {
            this.spawnDamagePopup(targetId, dmg, ev.damageType as DamageType | undefined, Boolean(ev.hitStop));
          }
        }
        return;
      }

      if (ev && typeof ev === 'object' && (ev.kind === 'combat:check' || ev.kind === 'combat:save' || ev.kind === 'combat:secret_check')) {
        if (ev.visibility === 'gm' && this.surface !== 'dm') return;
        const d20s = Array.isArray(ev.d20s) ? (ev.d20s as number[]) : undefined;
        const keptD20 = typeof ev.keptD20 === 'number' ? ev.keptD20 : d20s?.[0] ?? 10;
        const bonus = typeof ev.bonus === 'number' ? ev.bonus : 0;
        const total = typeof ev.total === 'number' ? ev.total : keptD20 + bonus;
        const label = String(ev.label ?? ev.skill ?? ev.ability ?? 'Check');
        this.rollCeremony = {
          id: makeUuid('remote-chk'),
          label,
          sides: 20,
          d20s: d20s ?? [keptD20],
          keptD20,
          bonus,
          total,
          verdict: keptD20 === 20 ? 'crit' : keptD20 === 1 ? 'nat1' : 'pending',
          stampText: keptD20 === 20 ? 'NAT 20!' : keptD20 === 1 ? 'NAT 1!' : null,
          chips: bonus !== 0 ? [{ id: 'mod', label: 'Mod', value: bonus, tone: bonus >= 0 ? 'add' : 'flat', tooltipKey: 'prof-bonus' }] : [],
          canRollDamageAnyway: false,
          isRemote: true,
          ts: Date.now(),
        };
        return;
      }

      const spec = (msg.rollSpec ?? {}) as { label?: string; formula?: string; sides?: number };
      const results = (msg.results ?? msg.result ?? {}) as { d20?: number; d20s?: number[]; total?: number; bonus?: number };
      const d20 = results.d20 ?? results.d20s?.[0] ?? (typeof msg.result === 'number' ? msg.result : 10);
      const bonus = typeof results.bonus === 'number' ? results.bonus : (typeof results.total === 'number' ? results.total - d20 : 0);
      const total = typeof results.total === 'number' ? results.total : d20 + bonus;
      this.rollCeremony = {
        id: makeUuid('remote-roll'),
        label: String(spec.label || msg.label || 'Party Roll'),
        sides: spec.sides ?? 20,
        d20s: results.d20s ?? [d20],
        keptD20: d20,
        bonus,
        total,
        verdict: d20 === 20 ? 'crit' : d20 === 1 ? 'nat1' : 'pending',
        stampText: d20 === 20 ? 'NAT 20!' : d20 === 1 ? 'NAT 1!' : null,
        chips: bonus !== 0 ? [{ id: 'mod', label: 'Mod', value: bonus, tone: bonus >= 0 ? 'add' : 'flat', tooltipKey: 'prof-bonus' }] : [],
        canRollDamageAnyway: false,
        isRemote: true,
        ts: Date.now(),
      };
      return;
    }

    if (type === 'cinema:dialogue') {
      const entryObj = (msg.entry ?? msg.payload) as Record<string, unknown> | undefined;
      this.showHadesDialogue({
        id: String(msg.entryId ?? entryObj?.id ?? makeUuid('dlg')),
        speaker: String(msg.speaker ?? entryObj?.speaker ?? 'Speaker'),
        npcId: msg.npcId ? String(msg.npcId) : entryObj?.npcId ? String(entryObj.npcId) : undefined,
        mood: String(msg.mood ?? entryObj?.mood ?? 'calm'),
        text: String(msg.text ?? entryObj?.text ?? ''),
        portraitUrl: msg.portraitUrl ? String(msg.portraitUrl) : null,
      });
      return;
    }

    if (type === 'cinema:scene') {
      const entryObj = (msg.entry ?? msg.payload) as Record<string, unknown> | undefined;
      const rawTitle =
        String(msg.title ?? '').trim() ||
        String(entryObj?.speaker ?? '').trim() ||
        String(msg.text ?? entryObj?.text ?? '').trim() ||
        this.activeScene?.title?.trim() ||
        'New Scene';
      const rawText = String(msg.text ?? entryObj?.text ?? '').trim();
      const rawSub = msg.subtitle
        ? String(msg.subtitle)
        : rawText && rawText !== rawTitle
          ? rawText
          : undefined;
      this.showSceneBanner({
        id: String(msg.sceneId ?? entryObj?.id ?? makeUuid('scn')),
        title: rawTitle,
        subtitle: rawSub,
        mood: (msg.mood as SceneMood) ?? 'tense',
        lightingTemp: (msg.lightingTemp as LightingTemp) ?? 'warm',
      });
      return;
    }

    if (type === 'cinema:whisper') {
      this.whisperClue = {
        id: String(msg.entryId ?? makeUuid('whisp')),
        speaker: String(msg.speaker ?? 'Whisper'),
        mood: String(msg.mood ?? 'secretive'),
        text: String(msg.text ?? ''),
      };
      return;
    }

    if (type === 'prompt:push') {
      const p = msg.prompt as TablePrompt | undefined;
      if (p && this.campaignView) {
        const exists = this.campaignView.pendingPrompts.some((x) => x.id === p.id);
        if (!exists) {
          this.campaignView = {
            ...this.campaignView,
            pendingPrompts: [...this.campaignView.pendingPrompts, p],
          };
        }
      }
      return;
    }

    if (type === 'co_dm:queue') {
      if (Array.isArray(msg.queue)) {
        this.pendingAiActions = msg.queue as PendingAiAction[];
        return;
      }
      const action = (msg.action ?? msg.pendingAction ?? msg) as PendingAiAction;
      const actionId = String(msg.pendingId ?? action?.id ?? '');
      if (actionId && action) {
        const normalized: PendingAiAction = { ...action, id: actionId };
        const rest = this.pendingAiActions.filter((a) => a.id !== actionId);
        this.pendingAiActions = [...rest, normalized];
      }
      return;
    }

    if (type === 'error') {
      const errText = String(msg.message ?? msg.error ?? 'Action rejected');
      this.pushWarning({ code: 'ws-error', text: errText, severity: 'warning' });
    }
  }

  // ---------------------------------------------------------------------------
  // Command Dispatch (Solo Local Engine + Live WebSocket)
  // ---------------------------------------------------------------------------

  async decideCoDm(
    actionId: string,
    decision: 'approve' | 'edit' | 'reject',
    opts?: { editedArgs?: Record<string, unknown>; reason?: string },
  ): Promise<boolean> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && !this.isSoloMode) {
      this.ws.send(
        JSON.stringify({
          type: 'co_dm:decide',
          reqId: makeUuid('codm'),
          pendingId: actionId,
          actionId,
          decision,
          ...(opts?.editedArgs ? { editedArgs: opts.editedArgs } : {}),
          ...(opts?.reason ? { reason: opts.reason } : {}),
        }),
      );
      this.pendingAiActions = this.pendingAiActions.filter((a) => a.id !== actionId);
      return true;
    }
    return this.dispatch({
      type: 'co_dm:resolve',
      actionId,
      decision,
      ...(opts?.editedArgs ? { editedArgs: opts.editedArgs } : {}),
      ...(opts?.reason ? { rejectionReason: opts.reason } : {}),
    });
  }

  async dispatch(cmd: CampaignCommand): Promise<boolean> {
    if (cmd.type === 'combat:resolve_attack' || cmd.type === 'combat:resolve_check') {
      // Clear any previous roll ceremony synchronously so stale Roll Damage Anyway buttons
      // never race an in-flight attack/check roundtrip.
      this.rollCeremony = null;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN && !this.isSoloMode) {
      const reqId = makeUuid('req');
      const needsRng = cmd.type === 'combat:resolve_attack' || cmd.type === 'combat:resolve_check';
      const clampSample = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(0.999999, n)) : 0.5);
      const rngSamples = needsRng
        ? Array.from({ length: 6 }, () => clampSample(Math.random()))
        : undefined;
      this.ws.send(
        JSON.stringify({
          type: 'command',
          reqId,
          command: cmd,
          ...(rngSamples ? { rngSamples } : {}),
        }),
      );
      return true;
    }

    if (!this.rawCampaign) return false;
    const actor: ActionActor =
      this.surface === 'dm'
        ? { role: 'gm', name: 'DM' }
        : { role: 'player', heroId: this.activeHeroKey ?? 'hero' };

    const outcome = dispatchAction(this.rawCampaign, actor, cmd);
    for (const w of outcome.warnings) {
      this.pushWarning(w);
    }
    if (!outcome.ok) {
      this.pushWarning({ code: 'command-failed', text: outcome.error, severity: 'warning' });
      return false;
    }

    this.updateFromRawCampaign(outcome.campaign);
    this.processDomainEvents(outcome.events);

    const idb = this.getIdb();
    if (idb) {
      await idb.saveCampaign(outcome.campaign).catch(() => {});
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // VFX, Roll Ceremony, Hades Cinema & Warning Orchestration
  // ---------------------------------------------------------------------------

  private processDomainEvents(events: readonly CampaignDomainEvent[]): void {
    for (const ev of events) {
      if (ev.kind === 'combat:attack') {
        this.handleAttackEvent(ev);
      } else if (ev.kind === 'combat:check') {
        this.handleCheckEvent(ev);
      } else if (ev.kind === 'combat:damage') {
        if (Date.now() - this.lastPopupAt > 250) {
          this.lastPopupAt = Date.now();
          this.spawnDamagePopup(ev.targetId, ev.damagePopped, ev.damageType, ev.hitStop);
        }
        if (ev.targetId === this.activeHeroCombatant?.id) {
          gpuBus.pulsePortrait({ kind: ev.cloakSnapped ? 'cloak-snap' : 'hit' });
        }
      } else if (ev.kind === 'combat:heal') {
        this.spawnDamagePopup(ev.targetId, `+${ev.healed}`, undefined, false, true);
        if (ev.targetId === this.activeHeroCombatant?.id) {
          gpuBus.pulsePortrait({ kind: 'heal' });
        }
      } else if (ev.kind === 'cinema:dialogue') {
        this.showHadesDialogue({
          id: ev.entryId,
          speaker: ev.speaker,
          npcId: ev.npcId,
          mood: ev.mood,
          text: ev.text,
          portraitUrl: ev.portraitUrl,
        });
      } else if (ev.kind === 'cinema:scene') {
        this.showSceneBanner({
          id: ev.sceneId,
          title: ev.title,
          subtitle: ev.subtitle,
          mood: ev.mood,
          lightingTemp: ev.lightingTemp,
        });
      } else if (ev.kind === 'cinema:whisper') {
        this.whisperClue = {
          id: ev.entryId,
          speaker: ev.speaker,
          mood: ev.mood,
          text: ev.text,
        };
      }
    }
  }

  private resolveStageEndpoints(attackerId?: string | null, targetId?: string | null): { from: ScreenPt | null; to: ScreenPt | null } {
    const heroPt =
      standeeCenterOf(attackerId) ??
      centerOf('[data-testid="hero-standee"]') ??
      centerOf('[data-testid="card-hand"]');
    const targetPt =
      standeeCenterOf(targetId) ??
      centerOf('[data-standee-role="enemy"][data-targeted="true"]') ??
      centerOf('[data-standee-role="enemy"]');
    return { from: heroPt, to: targetPt };
  }

  private shouldDedupeAttackEvent(ev: CombatAttackEvent): boolean {
    const now = Date.now();
    for (const [k, ts] of this.seenAttackEventAt) {
      if (now - ts > 1500) this.seenAttackEventAt.delete(k);
    }
    const key = `${ev.attackerId}:${ev.targetId}:${ev.attackName}:${ev.keptD20}:${ev.attackTotal}:${ev.damagePopped}`;
    const prev = this.seenAttackEventAt.get(key);
    if (prev !== undefined && now - prev < 400) {
      return true;
    }
    if (
      this.rollCeremony &&
      now - this.rollCeremony.ts < 400 &&
      this.rollCeremony.label === ev.attackName &&
      this.rollCeremony.keptD20 === ev.keptD20 &&
      this.rollCeremony.total === ev.attackTotal
    ) {
      this.seenAttackEventAt.set(key, now);
      return true;
    }
    this.seenAttackEventAt.set(key, now);
    return false;
  }

  private handleAttackEvent(ev: CombatAttackEvent): void {
    if (this.shouldDedupeAttackEvent(ev)) return;
    const verdict: RollCeremonyState['verdict'] = ev.isCrit
      ? 'crit'
      : ev.isNat1
        ? 'nat1'
        : ev.isHit
          ? 'hit'
          : 'miss';

    this.rollCeremony = {
      id: makeUuid('atk'),
      label: ev.attackName,
      sides: 20,
      d20s: ev.d20s,
      keptD20: ev.keptD20,
      bonus: ev.toHitBonus,
      total: ev.attackTotal,
      targetAc: ev.targetAc,
      targetId: ev.targetId,
      verdict,
      stampText: ev.isCrit ? 'CRIT!' : ev.isNat1 ? 'NAT 1' : ev.isHit ? 'HIT' : 'MISS',
      subText: ev.isCrit
        ? `${ev.damagePopped} ${ev.damageType}`
        : ev.isHit
          ? `${ev.damagePopped} ${ev.damageType}`
          : 'Whiff — click Roll Damage Anyway to override',
      damagePopped: ev.damagePopped,
      damageType: ev.damageType,
      vfxSignature: ev.vfxSignature,
      chips: [
        {
          id: 'to-hit',
          label: 'To Hit',
          value: ev.toHitBonus,
          tone: ev.toHitBonus >= 0 ? 'add' : 'flat',
          tooltipKey: 'prof-bonus',
        },
      ],
      canRollDamageAnyway: ev.isMiss || ev.isNat1,
      ts: Date.now(),
    };

    const { from, to } = this.resolveStageEndpoints(ev.attackerId, ev.targetId);
    // CRITICAL Nat 1 / Miss Safety: NEVER fire offensive hit lightning on miss/Nat 1!
    const fxKind: CombatVfxSignature = ev.isMiss || ev.isNat1 ? 'miss' : ev.isCrit ? 'crit' : ev.vfxSignature;
    const hitStopMs = ev.isCrit ? 45 : 0;
    gpuBus.fireFx({
      kind: fxKind,
      from,
      to,
      fromStandeeId: ev.attackerId,
      toStandeeId: ev.targetId,
      hitStopMs,
    });

    if (ev.isCrit) {
      this.triggerCritSplash(`${ev.attackName.toUpperCase()} CRIT!`, `${ev.damagePopped} ${ev.damageType} damage`);
      sfx('crit-boom');
    } else if (ev.isHit) {
      sfx('slash');
    } else {
      sfx('flap');
    }

    if (ev.isHit && ev.damagePopped > 0) {
      this.lastPopupAt = Date.now();
      this.spawnDamagePopup(ev.targetId, ev.damagePopped, ev.damageType, ev.isCrit);
    }
  }

  private handleCheckEvent(ev: CombatCheckEvent): void {
    const verdict: RollCeremonyState['verdict'] =
      ev.keptD20 === 20
        ? 'crit'
        : ev.keptD20 === 1
          ? 'nat1'
          : ev.passed === true
            ? 'save-pass'
            : ev.passed === false
              ? 'save-fail'
              : 'pending';

    this.rollCeremony = {
      id: makeUuid('chk'),
      label: ev.label,
      sides: 20,
      d20s: ev.d20s,
      keptD20: ev.keptD20,
      bonus: ev.bonus,
      total: ev.total,
      verdict,
      stampText:
        ev.passed === true ? 'PASS' : ev.passed === false ? 'FAIL' : ev.keptD20 === 20 ? 'NAT 20' : null,
      subText: ev.dc !== undefined ? `vs DC ${ev.dc}` : null,
      chips: [
        {
          id: 'mod',
          label: 'Mod',
          value: ev.bonus,
          tone: ev.bonus >= 0 ? 'add' : 'flat',
          tooltipKey: 'prof-bonus',
        },
      ],
      canRollDamageAnyway: false,
      ts: Date.now(),
    };
  }

  async playCard(card: ArenaCardDef, sourceEl?: HTMLElement | null, explicitTargetId?: string | null): Promise<void> {
    if (sourceEl) {
      setRollOriginFromEl(sourceEl, card.id);
    }
    const heroCombatant = this.activeHeroCombatant;
    const hero = this.activeHero;
    if (!hero || !heroCombatant) return;

    if (card.spent) {
      this.pushWarning({
        code: 'economy-override',
        text: `${card.name} overrides spent ${card.lane} economy this turn.`,
        severity: 'info',
      });
    }

    const targetId = explicitTargetId ?? this.targetedEnemyId ?? this.visibleEnemies[0]?.id ?? null;

    if (card.kind === 'item' && card.itemId) {
      this.rollCeremony = null;
      this.lastLocalAttackAt = Date.now();
      const pt = standeeCenterOf(heroCombatant.id) ?? centerOf('[data-testid="hero-standee"]');
      if (card.territory === 'heal') {
        const healRoll = rollDiceFormula(card.damageFormula || '2d4+2', Math.random);
        await this.dispatch({
          type: 'combatant:mutate',
          combatantId: heroCombatant.id,
          heal: healRoll.total,
        });
        gpuBus.fireFx({ kind: 'heal', from: pt, to: pt, hitStopMs: 0 });
        sfx('heal-chime');
        this.rollCeremony = {
          id: makeUuid('item-heal'),
          label: card.name,
          sides: 4,
          d20s: healRoll.rolls.length ? healRoll.rolls : [healRoll.total],
          keptD20: healRoll.rolls[0] ?? healRoll.total,
          bonus: healRoll.flat,
          total: healRoll.total,
          verdict: 'save-pass',
          stampText: `HEAL +${healRoll.total}`,
          chips: [{ id: 'flat', label: 'Bonus', value: healRoll.flat, tone: 'add' }],
          canRollDamageAnyway: false,
          ts: Date.now(),
        };
      } else {
        gpuBus.fireFx({ kind: 'arcane', from: pt, to: pt, hitStopMs: 0 });
      }
      const hid = this.activeHeroKey;
      if (hid) {
        await this.dispatch({
          type: 'party:character_command',
          heroId: hid,
          commandName: 'useItem',
          args: { itemId: card.itemId },
        });
      }
      return;
    }

    if (card.kind === 'feature') {
      this.lastLocalAttackAt = Date.now();
      const pt = standeeCenterOf(heroCombatant.id) ?? centerOf('[data-testid="hero-standee"]');
      if (card.territory === 'heal') {
        const healRoll = rollDiceFormula(card.damageFormula || '1d10+5', Math.random);
        await this.dispatch({
          type: 'combatant:mutate',
          combatantId: heroCombatant.id,
          heal: healRoll.total,
        });
        gpuBus.fireFx({ kind: 'heal', from: pt, to: pt, hitStopMs: 0 });
        sfx('heal-chime');
        this.rollCeremony = {
          id: makeUuid('feat-heal'),
          label: card.name,
          sides: 10,
          d20s: healRoll.rolls.length ? healRoll.rolls : [healRoll.total],
          keptD20: healRoll.rolls[0] ?? healRoll.total,
          bonus: healRoll.flat,
          total: healRoll.total,
          verdict: 'save-pass',
          stampText: `HEAL +${healRoll.total}`,
          chips: [{ id: 'flat', label: 'Bonus', value: healRoll.flat, tone: 'add' }],
          canRollDamageAnyway: false,
          ts: Date.now(),
        };
        return;
      }
      gpuBus.fireFx({ kind: card.territory === 'defence' ? 'shield' : 'arcane', from: pt, to: pt, hitStopMs: 0 });
      if (card.territory === 'defence') gpuBus.pulsePortrait({ kind: 'ward' });
      await this.dispatch({
        type: 'chronicle:narrate',
        text: `${hero.identity.name} activates ${card.name} (${card.kicker}).`,
        visibility: 'party',
        kind: 'system',
      });
      return;
    }

    if (card.kind === 'attack' || card.kind === 'spell') {
      if (!targetId && card.territory !== 'heal' && card.territory !== 'defence') {
        this.pushWarning({ code: 'no-target', text: 'Select or summon a target on stage first.', severity: 'warning' });
        return;
      }

      if (card.territory === 'heal') {
        this.lastLocalAttackAt = Date.now();
        const healRoll = rollDiceFormula(card.damageFormula || '1d8+3', Math.random);
        await this.dispatch({
          type: 'combatant:mutate',
          combatantId: heroCombatant.id,
          heal: healRoll.total,
        });
        const pt = standeeCenterOf(heroCombatant.id) ?? centerOf('[data-testid="hero-standee"]');
        gpuBus.fireFx({ kind: 'heal', from: pt, to: pt, hitStopMs: 0 });
        sfx('heal-chime');
        this.rollCeremony = {
          id: makeUuid('heal'),
          label: card.name,
          sides: 8,
          d20s: healRoll.rolls.length ? healRoll.rolls : [healRoll.total],
          keptD20: healRoll.rolls[0] ?? healRoll.total,
          bonus: healRoll.flat,
          total: healRoll.total,
          verdict: 'save-pass',
          stampText: `HEAL +${healRoll.total}`,
          chips: [{ id: 'flat', label: 'Bonus', value: healRoll.flat, tone: 'add' }],
          canRollDamageAnyway: false,
          ts: Date.now(),
        };
        return;
      }

      if (card.territory === 'defence' && !card.hitBonus && !card.saveDc) {
        const pt = standeeCenterOf(heroCombatant.id) ?? centerOf('[data-testid="hero-standee"]');
        gpuBus.fireFx({ kind: 'shield', from: pt, to: pt, hitStopMs: 0 });
        gpuBus.pulsePortrait({ kind: 'ward' });
        await this.dispatch({
          type: 'chronicle:narrate',
          text: `${hero.identity.name} raises ${card.name} (+5 AC ward).`,
          visibility: 'party',
          kind: 'system',
        });
        return;
      }

      if (card.saveDc && targetId) {
        this.lastLocalAttackAt = Date.now();
        const dmgRoll = rollDiceFormula(card.damageFormula || '2d8', Math.random);
        const dmgType: DamageType = card.damageType ?? 'force';
        const vfxSig: CombatVfxSignature =
          dmgType === 'fire' ? 'fire' : dmgType === 'thunder' || dmgType === 'lightning' ? 'thunder' : dmgType === 'psychic' ? 'psychic' : 'arcane';
        const { from, to } = this.resolveStageEndpoints(heroCombatant.id, targetId);
        gpuBus.fireFx({ kind: vfxSig, from, to, fromStandeeId: heroCombatant.id, toStandeeId: targetId, hitStopMs: 0 });
        this.spawnDamagePopup(targetId, dmgRoll.total, dmgType, false);
        this.rollCeremony = {
          id: makeUuid('save-spell'),
          label: card.name,
          sides: 20,
          d20s: dmgRoll.rolls.length ? dmgRoll.rolls : [dmgRoll.total],
          keptD20: dmgRoll.rolls[0] ?? dmgRoll.total,
          bonus: 0,
          total: dmgRoll.total,
          targetId,
          verdict: 'hit',
          stampText: `DC ${card.saveDc} ${card.saveAbility ?? 'DEX'}`,
          subText: `${dmgRoll.total} ${dmgType}`,
          damagePopped: dmgRoll.total,
          damageFormula: card.damageFormula || '2d8',
          damageType: dmgType,
          vfxSignature: vfxSig,
          chips: [{ id: 'save-dc', label: `${card.saveAbility ?? 'DEX'} DC`, value: card.saveDc, tone: 'add' }],
          canRollDamageAnyway: false,
          ts: Date.now(),
        };
        await this.dispatch({
          type: 'combatant:mutate',
          combatantId: targetId,
          damage: { amount: dmgRoll.total, damageType: dmgType },
        });
        return;
      }

      // Authoritative engine attack roll (Live WS server resolves AC & broadcasts combat:attack to all peers; Solo resolves locally)
      const mode = this.stageMoodFlags.adv ? 'advantage' : 'normal';
      const toHitBonus = card.hitBonus ?? 5;
      const damageFormula = card.damageFormula || '1d8+3';
      const damageType: DamageType = card.damageType ?? 'slashing';

      this.rollCeremony = null;
      this.lastLocalAttackAt = Date.now();
      await this.dispatch({
        type: 'combat:resolve_attack',
        attackerId: heroCombatant.id,
        targetId: targetId!,
        ...(card.actionId ? { actionId: card.actionId } : {}),
        attackName: card.name,
        attackKind: card.kind === 'spell' ? 'spell' : 'melee',
        toHitBonus,
        damageFormula,
        damageType,
        mode,
      });
      return;
    }

    if (card.kind === 'skill') {
      this.lastLocalAttackAt = Date.now();
      await this.dispatch({
        type: 'combat:resolve_check',
        combatantId: heroCombatant.id,
        checkKind: 'skill',
        skill: (card.skillKey as never) ?? 'perception',
        mode: this.stageMoodFlags.adv ? 'advantage' : 'normal',
      });
    }
  }

  async rollDamageAnyway(sourceEl?: HTMLElement | null): Promise<void> {
    if (!this.rollCeremony) return;
    if (sourceEl) setRollOriginFromEl(sourceEl, 'override-dmg');
    const targetId = this.rollCeremony.targetId ?? this.targetedEnemyId ?? this.visibleEnemies[0]?.id;
    const heroCombatant = this.activeHeroCombatant;
    const dmgRoll = rollDiceFormula(this.rollCeremony.damageFormula || '1d8+3', Math.random);
    const dmgType = this.rollCeremony.damageType ?? 'slashing';
    const vfxKind: CombatVfxSignature =
      dmgType === 'fire'
        ? 'fire'
        : dmgType === 'thunder' || dmgType === 'lightning'
          ? 'thunder'
          : dmgType === 'psychic'
            ? 'psychic'
            : 'melee';

    const { from, to } = this.resolveStageEndpoints(heroCombatant?.id, targetId);
    gpuBus.fireFx({
      kind: vfxKind,
      from,
      to,
      fromStandeeId: heroCombatant?.id,
      toStandeeId: targetId,
      hitStopMs: 0,
    });
    if (targetId) {
      this.spawnDamagePopup(targetId, dmgRoll.total, dmgType, false);
      await this.dispatch({
        type: 'combatant:mutate',
        combatantId: targetId,
        damage: { amount: dmgRoll.total, damageType: dmgType },
        allowOverride: true,
      });
    }
    this.rollCeremony = {
      ...this.rollCeremony,
      verdict: 'hit',
      stampText: `OVERRIDE ${dmgRoll.total}`,
      subText: `${dmgRoll.total} ${dmgType} (DM Override)`,
      canRollDamageAnyway: false,
    };
  }

  rollManualDie(sides: number, bonus = 0, label = `d${sides}`, sourceEl?: HTMLElement | null): void {
    this.lastLocalAttackAt = Date.now();
    if (sourceEl) setRollOriginFromEl(sourceEl, `die-${sides}`);
    const val = Math.floor(Math.random() * sides) + 1;
    const total = val + bonus;
    const isCrit = sides === 20 && val === 20;
    const isNat1 = sides === 20 && val === 1;
    this.rollCeremony = {
      id: makeUuid('manual'),
      label,
      sides,
      d20s: [val],
      keptD20: val,
      bonus,
      total,
      verdict: isCrit ? 'crit' : isNat1 ? 'nat1' : 'pending',
      stampText: isCrit ? 'NAT 20!' : isNat1 ? 'NAT 1!' : `${total}`,
      subText: bonus !== 0 ? `${val} + ${bonus}` : `Raw d${sides}`,
      chips: bonus !== 0 ? [{ id: 'manual-mod', label: 'Mod', value: bonus, tone: 'add' }] : [],
      canRollDamageAnyway: false,
      ts: Date.now(),
    };
    sfx(isCrit ? 'crit-boom' : 'die-bounce');
  }

  async rollAbilityOrSkill(
    kind: 'ability' | 'skill' | 'save',
    key: string,
    label: string,
    bonus: number,
    sourceEl?: HTMLElement | null,
  ): Promise<void> {
    if (sourceEl) setRollOriginFromEl(sourceEl, `${kind}-${key}`);
    const heroCombatant = this.activeHeroCombatant;
    const mode = this.stageMoodFlags.adv ? 'advantage' : 'normal';
    if (heroCombatant) {
      this.lastLocalAttackAt = Date.now();
      sfx('die-bounce');
      const ok = await this.dispatch({
        type: 'combat:resolve_check',
        combatantId: heroCombatant.id,
        checkKind: kind,
        ...(kind === 'skill' ? { skill: key as SkillKey } : { ability: key as AbilityKey }),
        mode,
      });
      if (ok) return;
    }
    this.rollManualDie(20, bonus, label, sourceEl);
  }

  async simulateIncomingAttack(): Promise<void> {
    const heroId = this.activeHeroKey;
    const hero = this.activeHero;
    const heroCombatant = this.activeHeroCombatant;
    const enemy = this.visibleEnemies[0];
    if (!heroId || !hero || !heroCombatant) return;

    if (this.ws && this.ws.readyState === WebSocket.OPEN && !this.isSoloMode) {
      this.ws.send(
        JSON.stringify({
          type: 'command',
          reqId: makeUuid('strike'),
          command: {
            type: 'prompt:push',
            prompt: {
              kind: 'incoming_attack',
              visibility: 'party',
              title: `Incoming Attack on ${hero.identity.name}`,
              description: `${enemy?.name ?? 'Corsair'} lunges with a Scimitar!`,
              targetHeroIds: [heroId],
              targetCombatantIds: [heroCombatant.id],
              eligibleReactions: [
                {
                  combatantId: heroCombatant.id,
                  heroId,
                  combatantName: hero.identity.name,
                  reactionId: 'shield',
                  reactionName: 'Shield',
                  eligible: true,
                  canOverride: true,
                  verdict: `BLOCKS HIT · AC ${heroCombatant.ac?.total ?? 16} -> ${(heroCombatant.ac?.total ?? 16) + 5} (vs 19)`,
                  summary: 'Raises AC by +5 until start of next turn.',
                  tooltipId: 'shield-spell',
                  territory: 'defence',
                  warnings: [],
                },
              ],
              attackerId: enemy?.id ?? null,
              attackerName: enemy?.name ?? 'Corsair Raider',
              targetId: heroCombatant.id,
              targetName: hero.identity.name,
              attackName: 'Scimitar Slash',
              attackKind: 'melee',
              attackRoll: 19,
              toHitBonus: 5,
              isCrit: false,
              pendingDamage: 8,
              damageType: 'slashing',
            },
          },
        }),
      );
      return;
    }

    const baseAc = heroCombatant.ac?.total ?? derivedOf(hero).ac.total.total;
    const soloPromptCmd: CampaignCommand = {
      type: 'prompt:push',
      prompt: {
        kind: 'incoming_attack',
        visibility: 'party',
        title: `Incoming Strike on ${hero.identity.name}`,
        description: `${enemy?.name ?? 'Captain Marlowe Vane'} strikes at ${hero.identity.name}!`,
        targetHeroIds: [heroId],
        targetCombatantIds: [heroCombatant.id],
        eligibleReactions: [
          {
            combatantId: heroCombatant.id,
            heroId,
            combatantName: hero.identity.name,
            reactionId: 'shield',
            reactionName: 'Shield',
            eligible: true,
            canOverride: true,
            verdict: `BLOCKS HIT · AC ${baseAc} -> ${baseAc + 5} (vs ${baseAc + 2})`,
            summary: `Shield raises AC to ${baseAc + 5} and blocks the attack.`,
            tooltipId: 'shield-spell',
            territory: 'defence',
            warnings: [],
          },
          {
            combatantId: heroCombatant.id,
            heroId,
            combatantName: hero.identity.name,
            reactionId: 'uncanny-dodge',
            reactionName: 'Uncanny Dodge',
            eligible: true,
            canOverride: true,
            verdict: 'HALVES HIT · TAKE 4 (was 8)',
            summary: 'Halves incoming attack damage.',
            tooltipId: 'uncanny-dodge',
            territory: 'defence',
            warnings: [],
          },
        ],
        attackerId: enemy?.id ?? null,
        attackerName: enemy?.name ?? 'Captain Marlowe Vane',
        targetId: heroCombatant.id,
        targetName: hero.identity.name,
        attackName: 'Corsair Sabre',
        attackKind: 'melee',
        attackRoll: Math.max(20, baseAc + 5),
        toHitBonus: 5,
        isCrit: false,
        pendingDamage: 8,
        damageType: 'slashing',
      },
    };
    if (this.rawCampaign) {
      const outcome = dispatchAction(this.rawCampaign, { role: 'gm', name: 'Solo Simulator' }, soloPromptCmd);
      if (!outcome.ok) {
        this.pushWarning({ code: 'strike-sim-failed', text: outcome.error, severity: 'warning' });
        return;
      }
      this.updateFromRawCampaign(outcome.campaign);
      this.processDomainEvents(outcome.events);
      const idb = this.getIdb();
      if (idb) {
        await idb.saveCampaign(outcome.campaign).catch(() => {});
      }
    }
  }

  private resolveViewerHeroId(): string {
    return (
      (this.campaignView?.viewer.role === 'player' && this.campaignView.viewer.heroId
        ? this.campaignView.viewer.heroId
        : null) ??
      this.activeHeroKey ??
      'hero-1'
    );
  }

  async respondToReaction(promptId: string, action: 'reaction' | 'pass', reactionId?: ReactionId, slotLevel?: number): Promise<void> {
    const heroId = this.resolveViewerHeroId();
    if (action === 'reaction') {
      const pt = centerOf('[data-testid="hero-standee"]');
      gpuBus.fireFx({ kind: 'shield', from: pt, to: pt, hitStopMs: 0 });
      gpuBus.pulsePortrait({ kind: 'ward' });
      sfx('deflect');
    } else {
      sfx('click');
    }
    await this.dispatch({
      type: 'prompt:respond',
      promptId,
      responderHeroId: heroId,
      action,
      ...(reactionId ? { reactionId } : {}),
      ...(slotLevel ? { slotLevel } : {}),
    });
  }

  async respondToPromptRoll(prompt: TablePrompt): Promise<void> {
    const heroId = this.resolveViewerHeroId();
    await this.dispatch({
      type: 'prompt:respond',
      promptId: prompt.id,
      responderHeroId: heroId,
      action: 'roll',
      mode: this.stageMoodFlags.adv ? 'advantage' : 'normal',
    });
  }

  async toggleConditionOrState(kind: 'hidden' | 'displaced' | 'steady-aim' | 'dodging' | 'concentration' | 'fly' | 'bless'): Promise<void> {
    const heroId = this.resolveViewerHeroId();
    const combatant = this.activeHeroCombatant;
    const hero = this.activeHero;
    if (!heroId || !hero) return;

    if (kind === 'steady-aim') {
      const nextAdv = !this.stageMoodFlags.adv;
      this.localAdvActive = nextAdv;
      this.localAdvOverride = nextAdv;
      const cur: SelfStateId[] = hero.combat.selfStates ?? [];
      const next: SelfStateId[] = nextAdv
        ? (cur.includes('steady-aim') ? cur : [...cur, 'steady-aim'])
        : cur.filter((s) => s !== 'steady-aim');
      await this.dispatch({
        type: 'party:update_hero',
        heroId,
        character: { ...hero, combat: { ...hero.combat, selfStates: next } },
      });
      return;
    }

    if (kind === 'hidden') {
      const nextHidden = !this.stageMoodFlags.unseen;
      this.localHiddenOverride = nextHidden;
      const cur: SelfStateId[] = hero.combat.selfStates ?? [];
      const next: SelfStateId[] = nextHidden
        ? (cur.includes('hidden') ? cur : [...cur, 'hidden'])
        : cur.filter((s) => s !== 'hidden');
      await this.dispatch({
        type: 'party:update_hero',
        heroId,
        character: { ...hero, combat: { ...hero.combat, selfStates: next } },
      });
      return;
    }

    if (kind === 'displaced') {
      const nextCloak = !this.stageMoodFlags.cloak;
      this.localCloakOverride = nextCloak;
      if (nextCloak) gpuBus.pulsePortrait({ kind: 'cloak-snap' });
      await this.dispatch({
        type: 'party:update_hero',
        heroId,
        character: { ...hero, combat: { ...hero.combat, cloakOn: nextCloak } },
      });
      return;
    }

    if (kind === 'dodging') {
      const cur: SelfStateId[] = hero.combat.selfStates ?? [];
      const next: SelfStateId[] = cur.includes('dodging')
        ? cur.filter((s) => s !== 'dodging')
        : [...cur, 'dodging'];
      await this.dispatch({
        type: 'party:update_hero',
        heroId,
        character: { ...hero, combat: { ...hero.combat, selfStates: next } },
      });
      return;
    }

    if (kind === 'concentration' && combatant) {
      const nextConc = combatant.concentration ? null : { spellId: 'bless', spellName: 'Bless' };
      if (nextConc) gpuBus.pulsePortrait({ kind: 'conc' });
      await this.dispatch({
        type: 'combatant:mutate',
        combatantId: combatant.id,
        concentration: nextConc,
      });
    }
  }

  async updateActiveHero(nextChar: Character): Promise<boolean> {
    const heroId = this.resolveViewerHeroId();
    if (!heroId) return false;

    // Immediate optimistic local update so AC / HP / Slots / Attunement reflect <16ms in Mast & Dossiers
    if (this.campaignView) {
      const nextDerived = derivedOf(nextChar);
      const nextParty = { ...this.campaignView.party, [heroId]: nextChar };
      let nextEncounter = this.campaignView.encounter;
      if (nextEncounter) {
        const nextCombatants = { ...nextEncounter.combatants };
        for (const [cid, c] of Object.entries(nextCombatants)) {
          if (c.characterId === heroId || c.id === heroId) {
            nextCombatants[cid] = {
              ...c,
              ac: nextDerived.ac.total,
              hpView:
                c.hpView.mode === 'exact'
                  ? { mode: 'exact', cur: nextChar.vitals.hp, max: nextDerived.hp.effectiveMax, temp: nextChar.vitals.temp }
                  : c.hpView,
            };
          }
        }
        nextEncounter = { ...nextEncounter, combatants: nextCombatants };
      }
      this.campaignView = {
        ...this.campaignView,
        party: nextParty,
        encounter: nextEncounter,
      };
    }

    return this.dispatch({
      type: 'party:update_hero',
      heroId,
      character: nextChar,
    });
  }

  spawnDamagePopup(targetId: string, amount: number | string, damageType?: DamageType, isCrit = false, isHeal = false): void {
    const pt =
      standeeCenterOf(targetId) ??
      centerOf('[data-standee-role="enemy"][data-targeted="true"]') ??
      centerOf('[data-standee-role="enemy"]') ??
      { x: typeof window !== 'undefined' ? window.innerWidth * 0.65 : 640, y: 260 };

    const id = makeUuid('dmg');
    const item: DamagePopupItem = {
      id,
      targetId,
      amount,
      damageType,
      isCrit,
      isHeal,
      x: pt.x + (Math.random() * 24 - 12),
      y: Math.max(84, pt.y - 44),
    };
    this.damagePopups = [...this.damagePopups, item];
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        this.damagePopups = this.damagePopups.filter((p) => p.id !== id);
      }, 1700);
    }
  }

  triggerCritSplash(title = 'CRITICAL HIT!', subtitle?: string): void {
    this.critSplash = { active: true, title, subtitle };
    if (typeof window !== 'undefined') {
      if (this.critTimer !== null) window.clearTimeout(this.critTimer);
      this.critTimer = window.setTimeout(() => {
        this.critSplash = { ...this.critSplash, active: false };
      }, 1450);
    }
  }

  showHadesDialogue(dlg: HadesDialogueState): void {
    this.hadesDialogue = dlg;
  }

  showSceneBanner(banner: SceneBannerState): void {
    this.sceneBanner = banner;
    if (typeof window !== 'undefined') {
      if (this.sceneTimer !== null) window.clearTimeout(this.sceneTimer);
      this.sceneTimer = window.setTimeout(() => {
        this.sceneBanner = null;
      }, 3600);
    }
  }

  pushWarning(w: RuleWarning): void {
    const id = makeUuid('warn');
    this.ruleWarnings = [
      ...this.ruleWarnings.slice(-3),
      { id, code: w.code, text: w.text, source: w.source, severity: w.severity ?? 'warning' },
    ];
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        this.ruleWarnings = this.ruleWarnings.filter((x) => x.id !== id);
      }, 5000);
    }
  }

  dismissWarning(id: string): void {
    this.ruleWarnings = this.ruleWarnings.filter((x) => x.id !== id);
  }
}

export const tableClient = new TableClient();
