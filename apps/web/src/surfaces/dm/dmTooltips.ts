import { makeCampaignTermSource, type Campaign, type CampaignView, type TermSource, type TipEntry } from '@chadwick/core';
import { evaluateEncounterDifficulty, xpForCr } from '@chadwick/compendium';

export interface DmTooltipStats {
  partySize: number;
  partyLevels: number[];
  monsterCount: number;
  rawXp: number;
  multiplier: number;
  adjustedXp: number;
  difficulty: string;
  easy: number;
  medium: number;
  hard: number;
  deadly: number;
}

export function computeDmEncounterStats(source: Campaign | CampaignView | null): DmTooltipStats {
  if (!source) {
    return {
      partySize: 3,
      partyLevels: [5, 5, 5],
      monsterCount: 0,
      rawXp: 0,
      multiplier: 1,
      adjustedXp: 0,
      difficulty: 'trivial',
      easy: 750,
      medium: 1500,
      hard: 2250,
      deadly: 3300,
    };
  }

  const partyLevels = Object.values(source.party ?? {}).map((hero) => {
    const lv = (hero.classes ?? []).reduce((sum, c) => sum + (c.level ?? 0), 0);
    return Math.max(1, lv || 1);
  });
  const effectiveLevels = partyLevels.length > 0 ? partyLevels : [1];

  const monsters = Object.values(source.encounter?.combatants ?? {})
    .filter((c) => c.side === 'hostile')
    .map((c) => {
      const cr = c.cr ?? 0.5;
      const raw = c as unknown as { xp?: number };
      return {
        id: c.id,
        name: c.name,
        cr,
        xp: typeof raw.xp === 'number' ? raw.xp : xpForCr(cr),
        count: 1,
      };
    });

  const evalRes = evaluateEncounterDifficulty(effectiveLevels, monsters);
  return {
    partySize: evalRes.partySize,
    partyLevels: evalRes.partyLevels,
    monsterCount: evalRes.monsterCount,
    rawXp: evalRes.rawXp,
    multiplier: evalRes.multiplier,
    adjustedXp: evalRes.adjustedXp,
    difficulty: evalRes.difficulty,
    easy: evalRes.thresholds.easy,
    medium: evalRes.thresholds.medium,
    hard: evalRes.thresholds.hard,
    deadly: evalRes.thresholds.deadly,
  };
}

export function makeDmWarTableTermSource(getCampaign: () => Campaign | CampaignView | null): TermSource {
  const base = makeCampaignTermSource(getCampaign);

  return (rawKey: string): TipEntry | undefined => {
    const key = rawKey.trim();
    const stats = computeDmEncounterStats(getCampaign());

    if (key === 'dm-cr-difficulty') {
      return {
        title: `Encounter Difficulty: ${stats.difficulty.toUpperCase()}`,
        tag: '2014 DMG pp. 82–83 · Live Encounter Math',
        plainFirst: true,
        parts: [
          { label: 'Hostiles', value: stats.monsterCount },
          { label: 'Raw XP', value: stats.rawXp },
          { label: 'Multiplier (×' + stats.multiplier + ')', value: stats.adjustedXp - stats.rawXp, term: 'dm-xp-multiplier' },
        ],
        total: `${stats.adjustedXp.toLocaleString('en-US')} Adj. XP`,
        body: `Evaluated against <strong>${stats.partySize} heroes</strong> (Lv ${stats.partyLevels.join(', ')}) using {{dm-xp-multiplier|Encounter Multiplier}} and {{dm-party-thresholds|Party XP Thresholds}}.`,
        note: 'Adjusted XP gauges combat threat; award <strong>Raw XP</strong> (' + stats.rawXp.toLocaleString('en-US') + ') upon victory.',
      };
    }

    if (key === 'dm-xp-multiplier') {
      return {
        title: 'Encounter Multiplier Ladder',
        tag: '2014 DMG p. 82 · Action Economy Tax',
        body: `Multiple foes multiply effective threat: <strong>1 foe = ×1</strong>, <strong>2 = ×1.5</strong>, <strong>3–6 = ×2</strong>, <strong>7–10 = ×2.5</strong>, <strong>11–14 = ×3</strong>, <strong>15+ = ×4</strong>.<br>Parties of &lt;3 heroes shift one step harder; parties of 6+ shift one step easier.`,
        note: `Current table (${stats.partySize} heroes vs ${stats.monsterCount} hostiles): <strong>×${stats.multiplier}</strong> applied to {{dm-party-thresholds|Party XP Thresholds}}.`,
      };
    }

    if (key === 'dm-party-thresholds') {
      return {
        title: 'Party XP Thresholds',
        tag: `DMG p. 82 · ${stats.partySize} Heroes`,
        plainFirst: true,
        parts: [
          { label: 'Easy', value: stats.easy },
          { label: 'Medium', value: stats.medium },
          { label: 'Hard', value: stats.hard },
          { label: 'Deadly', value: stats.deadly },
        ],
        body: `Sum of per-hero thresholds for levels <strong>${stats.partyLevels.join(', ')}</strong>. Balance encounters around {{dm-turn-economy|Turn Action Economy}} and long-rest pacing.`,
        note: 'Deadly encounters can drop one or more heroes to 0 HP without tactical {{cover-rules|Cover}} or focus fire.',
      };
    }

    if (key === 'dm-turn-economy') {
      return {
        title: 'Turn Action Economy & Cadence',
        tag: '2014 PHB p. 189 · DM War Table',
        body: 'Each combatant receives <strong>1 Action</strong>, up to <strong>1 Bonus Action</strong>, movement up to Speed, and <strong>1 Reaction</strong> per round (including {{opportunity-attack|Opportunity Attacks}}).',
        note: 'Advancing turn with <strong>[N]</strong> automatically rolls monster {{dm-recharge-56|Recharge 5–6}} abilities and ticks timed effects.',
      };
    }

    if (key === 'dm-recharge-56') {
      return {
        title: 'Recharge (5–6 / 6) Abilities',
        tag: '2014 MM p. 11 · Automated on Turn Start',
        body: 'At the start of the monster’s turn, roll <strong>1d6</strong>. On a qualifying number (e.g. 5 or 6), the expended special action refreshes immediately. Governed by {{dm-turn-economy|Turn Action Economy}}.',
        note: 'DMs may manually toggle Recharge ready/expended in the Standee Inspector at any time.',
      };
    }

    if (key === 'dm-legendary-pool') {
      return {
        title: 'Legendary Action Pool',
        tag: '2014 MM p. 11 · Off-Turn Pressure',
        body: 'Legendary creatures regain all spent Legendary Actions at the start of their turn and may spend them at the end of another creature’s turn. Balances solo bosses against {{dm-party-thresholds|Party XP Thresholds}}.',
      };
    }

    if (key === 'dm-secret-roll') {
      return {
        title: 'Behind-the-Screen Secret Roll',
        tag: 'Strictly GM-Only · Zero Player Wire Leak',
        body: 'Rolls <strong>1d20 + modifier</strong> against a hero’s Passive Perception, Insight, or Investigation without transmitting any frame to player WebSockets. Respects {{cover-rules|Cover}} and {{st-hidden|Hidden}} stealth rules.',
      };
    }

    if (key === 'dm-wire-visibility') {
      return {
        title: 'Wire-Security Projection',
        tag: 'Server-Enforced Player Strip',
        body: 'Controls what player sockets receive: <strong>Hidden</strong> omits the standee completely; <strong>Bloodied</strong> exposes only healthy/bloodied/down; <strong>AC Hidden</strong> strips numeric AC until revealed. Ties directly into {{st-hidden|Unseen / Stealth}}.',
      };
    }

    if (key === 'dm-codm-queue') {
      return {
        title: 'AI Co-DM Approval Gate',
        tag: 'Human-in-the-Loop MCP Co-Pilot',
        body: 'When <strong>Auto-Run</strong> is OFF, mutating MCP AI-GM calls pause in the Co-DM Dock for your Approve, Edit Args, or Reject decision. Read-only queries bypass the queue with {{dm-wire-visibility|Wire Security}} intact.',
      };
    }

    if (key === 'dm-compendium-buckets') {
      return {
        title: 'Context-Scoped Book Buckets',
        tag: 'Core · Expanded · Settings · Collapsed Reprints',
        body: 'Filter search results across <strong>Core</strong> (PHB/MM/DMG), <strong>Expanded</strong> (XGE/TCE/MPMM), and <strong>Settings</strong> (ERLW/VRGR/SCC). Canonical reprints collapse to one card with clickable edition pills, keeping {{dm-party-thresholds|Party XP Thresholds}} clean.',
      };
    }

    if (key === 'dm-5etools-import') {
      return {
        title: '5etools & Homebrew Pack Dropzone',
        tag: 'SQLite FTS5 + SHA-256 Deduplication',
        body: 'Drop any 5etools monster, spell, item, or feat JSON file (or Chadwick Homebrew pack). Entries validate through Zod schemas and persist locally with SHA-256 deduplication for {{dm-cr-difficulty|Encounter Math}}.',
      };
    }

    if (key === 'dm-world-visibility') {
      return {
        title: 'World Bible Party vs GM Visibility',
        tag: 'Living World Memory · Wire Security',
        body: '<strong>Party</strong> entries project to Player Lore dossiers and Relationship Graphs; <strong>GM Only</strong> entries and <em>GM Secrets</em> fields are stripped by {{dm-wire-visibility|Wire Security}} before leaving the server.',
      };
    }

    return base(key);
  };
}
