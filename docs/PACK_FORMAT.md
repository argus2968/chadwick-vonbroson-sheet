# Chadwick V2 — Compendium & Homebrew Pack Format

Chadwick V2 uses a **data-driven, zero-token compendium pipeline** backed by **SQLite FTS5 (`porter unicode61`)**. Everything—built-in SRD 5.1, local 5etools v2.0.0 2014 datasets, and custom campaign homebrew—normalizes into `CompendiumPackBundle` records without burning AI tokens.

---

## 1. Compendium Kinds & Data Model

Every entry stored in `compendium_entries` belongs to one of **14 `CompendiumKind` categories** (`packages/compendium/src/types.ts`):

`monster` · `spell` · `item` · `class` · `subclass` · `race` · `background` · `feat` · `condition` · `rule` · `invocation` · `metamagic` · `infusion` · `fighting_style`

### `CompendiumEntry` Shape
```json
{
  "id": "fireball",
  "kind": "spell",
  "packId": "5etools-2014",
  "name": "Fireball",
  "source": "PHB",
  "sourceTier": 1,
  "canonicalSlug": "fireball",
  "facetTags": ["evocation", "aoe", "fire"],
  "summary": "Lv 3 Evocation · Action, 150 feet · Sorcerer/Wizard",
  "cr": null,
  "creatureType": null,
  "spellLevel": 3,
  "school": "evocation",
  "classTags": ["sorcerer", "wizard"],
  "rarity": null,
  "searchText": "Fireball evocation sorcerer wizard ...",
  "data": { }
}
```
Summaries are clamped to `<= 100` characters (`~25` tokens) so `lookup_compendium` returns high-signal previews without inflating AI context windows.

---

## 2. V2 Homebrew Pack JSON Schema (`chadwick.homebrew`)

Portable homebrew packs use `format: "chadwick.homebrew"` and `schemaVersion: 1` (`packages/compendium/src/importers/homebrew.ts`), validated with Zod v4 via `importHomebrewPack` and exported via `exportHomebrewPack`:

```json
{
  "format": "chadwick.homebrew",
  "schemaVersion": 1,
  "packId": "ashen-crown-homebrew",
  "name": "The Ashen Crown Homebrew",
  "version": "1.0.0",
  "author": "Charlie",
  "description": "Custom monsters, spells, magic items, subclasses, and house rules.",
  "exportedAt": 1765000000000,
  "entries": {
    "monsters": [
      {
        "id": "cinder-stalker",
        "name": "Cinder Stalker",
        "size": "medium",
        "creatureType": "monstrosity",
        "ac": 15,
        "hp": 68,
        "speed": { "walk": 40, "climb": 20 },
        "abilities": { "STR": 16, "DEX": 17, "CON": 14, "INT": 6, "WIS": 12, "CHA": 8 },
        "damageResistances": [{ "type": "fire" }],
        "actions": [
          {
            "id": "claw",
            "name": "Ember Claw",
            "kind": "melee",
            "toHit": 6,
            "damage": [
              { "formula": "1d8+3", "damageType": "slashing" },
              { "formula": "1d6", "damageType": "fire" }
            ]
          }
        ]
      }
    ],
    "spells": [
      {
        "name": "Cinder Step",
        "level": 2,
        "school": "conjuration",
        "castingTime": "1 bonus action",
        "range": "Self",
        "components": ["V"],
        "duration": "Instantaneous",
        "concentration": false,
        "ritual": false,
        "classes": ["sorcerer", "warlock"],
        "description": "Teleport up to 30 feet to an unoccupied space and deal 2d6 fire damage within 5 feet of origin."
      }
    ],
    "items": [
      {
        "name": "Cloak of Ash",
        "category": "wondrous",
        "rarity": "rare",
        "attunement": true,
        "description": "Grants +1 to AC and resistance to fire damage.",
        "effects": [
          { "type": "ac.bonus", "value": 1 },
          { "type": "resistance", "damage": "fire" }
        ]
      }
    ],
    "subclasses": [
      {
        "name": "Oath of Cinders",
        "className": "Paladin",
        "brief": "Channel volcanic judgment and protective ash.",
        "features": [
          { "level": 3, "name": "Cinder Smite", "summary": "Ignite targets hit by Divine Smite." }
        ]
      }
    ],
    "rules": [
      {
        "name": "Flanking (Advantage)",
        "category": "Combat",
        "description": "Two allies on opposite sides of an enemy gain advantage on melee attacks."
      }
    ]
  }
}
```

### Automatic DMG 2014 CR Estimation
If a monster in `entries.monsters` omits `cr`, `importHomebrewPack` automatically computes Challenge Rating and XP via `estimateMonsterCr` following **DMG 2014 pp. 274–278** (effective HP with resistance/immunity multipliers, Legendary Resistance/Regeneration/Magic Resistance adjustments, effective AC shift, 3-round average DPR with Multiattack/AoE/Legendary Actions, and attack/save DC shift).

### Importing Homebrew Packs
- **HTTP API:** `POST /api/compendium/import` with the `chadwick.homebrew` JSON body (or `{ format: "5etools", packId, packName, data }` for 5etools JSON).
- **MCP Live Forging:** AI GMs call `upsert_homebrew` (`sourceTier: 0`) to add/update entries mid-session and index them immediately in FTS5.
- **DM Console:** Use the **Pack Importer** or **Visual Homebrew Forge** tabs.

---

## 3. `Effect[]` Mechanical Modifiers

Items, feats, features, and class options in `@chadwick/core` and `@chadwick/compendium` drive character derivation through typed `Effect[]` records (`packages/core/src/character/model/types.ts`)—never hardcoded item IDs:

| `type` | Fields | Purpose |
|---|---|---|
| `ac.base` | `base`, `dexCap` (`number \| null`), `ability?`, `allowsShield?` | Armor, unarmored defense, or natural armor AC formula. |
| `ac.bonus` | `value`, `when?` (`EffectWhen[]`) | Flat AC bonus (e.g., Cloak of Protection, Defense fighting style). |
| `save.bonus` | `value`, `saves?` (`AbilityKey[]`), `deathSaves` (`boolean`) | Saving throw bonuses (omitting `saves` applies to all six). |
| `check.bonus` | `value` | Global bonus to ability checks (skills, tools, initiative). |
| `initiative.bonus` | `value` (`number \| AbilityKey`) | Flat initiative bonus or extra ability modifier (e.g., Alert, Rakish Audacity). |
| `advantage` | `on` (`RollTag[]`), `when?` | Conditional or unconditional advantage on attacks, saves, skills, or initiative. |
| `speed` | `mode` (`walk \| fly \| swim \| climb`), `value`, `hover?`, `when?` | Movement speed grants (e.g., *Shadow-Step Boots* fly 30 ft hover while within capacity). |
| `sense` | `sense` (`darkvision \| blindsight \| truesight \| tremorsense`), `range` | Special sense range in feet. |
| `resistance` | `damage` (`DamageType \| "all"`) | Damage resistance. |
| `proficiency` | `category` (`save \| skill \| tool \| armor \| weapon \| language`), `value`, `rank?` | Provenance record for proficiencies. |
| `ability.increase` | `ability`, `value` | Provenance record for ability score increases. |
| `resource` | `pool` | Links a named resource pool (uses, charges, dice). |
| `attack` | `profile` (`AttackProfile`) | Grants a weapon or spell attack row. |
| `cast` | `spell`, `components` (`"none" \| "normal"`), `consumes` (`"item" \| "pool" \| "nothing"`) | Spellcasting from items, scrolls, tattoos, or Ring of Spell Storing. |
| `consumable` | `use` (`ConsumableUse`), `action` (`ActionCost`) | Single-use potions, oils, or supplies. |
| `special` | `key` (`SpecialKey`) | Named universal 5e rule hook (e.g., `uncanny-dodge`, `evasion`, `cloak-of-displacement`, `sentinel-shield`, `second-wind`). |

---

## 4. 5etools v2.0.0 2014 CLI Import

Chadwick V2 includes a zero-token deterministic 5etools v2.0.0 importer (`packages/compendium/src/importers/fiveETools.ts` + CLI `scripts/compendium/import-5etools.ts`) that imports a local 5etools `data/` directory or individual JSON files directly into SQLite FTS5.

### CLI Usage
```bash
# Import a local 5etools data/ directory using the strict 2014 edition filter (default)
pnpm exec tsx scripts/compendium/import-5etools.ts --dir /path/to/5etools/data --edition 2014

# Or use the CHADWICK_5ETOOLS_DIR environment variable
CHADWICK_5ETOOLS_DIR=/path/to/5etools/data pnpm exec tsx scripts/compendium/import-5etools.ts

# Optional flags:
#   --db <path>         Target SQLite file (default: ./data/table.sqlite)
#   --edition 2014|all  Edition filter (default: 2014)
#   --pack-id <id>      Override pack ID (default: 5etools-2014)
#   --pack-name <name>  Override display name
#   --force             Re-import even if SHA-256 content_hash is unchanged
```

### Automatic Directory Discovery & Enrichment
When pointed at a 5etools `data/` directory, `discoverFiveEToolsFiles` automatically:
- Reads `books.json` and `adventures.json` to classify source tiers and exclude post-2024-09-01 releases.
- Loads `bestiary/template.json` (`monsterTemplate[]`) to expand monster templates.
- Loads `spells/sources.json` to hydrate exact spell `classes` and `classTags`.
- Ignores `generated/`, `book/`, `adventure/`, `foundry/`, `.git/`, `node_modules/`, `fluff-*.json`, `index.json`, `sources.json`, `changelog.json`, and `renderdemo.json`.
- Parses `{@...}` inline formatting tags (`{@atk}`, `{@hit}`, `{@damage}`, `{@dc}`, `{@condition}`, `{@spell}`, `{@recharge}`, etc.) into clean readable text and structured combat metadata.

---

## 5. Strict 2014 Edition Filtering (2024 / 5.5e Exclusion)

With `--edition 2014` (the default across both CLI and `importFiveEToolsJson`), the importer enforces strict 2014–2023 rules purity:
- Excludes **`XPHB`**, **`XDMG`**, and **`XMM`** (`DEFAULT_2024_EXCLUDED_SOURCES`).
- Excludes any entry tagged `edition: "one"`.
- Excludes every book in `books.json` and adventure in `adventures.json` with `published >= "2024-09-01"` (evaluated against the entry's `source`, `_copy.source`, or `inherits.source`).
- Filters 2024 class/subclass references out of `spells/sources.json` hydration.

Pass `--edition all` only if you intentionally want post-2024-09-01 sources included.

---

## 6. `_copy`, `_mod`, `_templates`, and `_preserve` Inheritance

`resolveFiveEToolsCopies` implements multi-hop 5etools inheritance deterministically with cycle detection (`circular_copy` warnings) and missing-base protection (`missing_copy_target`):
1. **Base resolution:** Resolves `raw._copy` (`name` + `source`, with name fallback) recursively across the payload and `externalBases`.
2. **`_preserve` metadata stripping:** Strips base-only metadata (`page`, `otherSources`, `srd`, `basicRules`, etc.) unless explicitly kept via `_copy._preserve` (individual field keys or `"*": true`).
3. **`_templates` expansion:** Applies `bestiary/template.json` `monsterTemplate[]` entries listed in `_copy._templates`, expanding name/shortName placeholders, `_root` assignments, and `_mod` blocks before the entry's own `_mod`.
4. **`_mod` transformations:** Supports `replaceTxt`, `appendArr`, `prependArr`, `removeArr`, `replaceArr`, `replaceOrAppendArr`, `insertArr`, `*` wildcard operations, `scalarAddProp`, `scalarAddHit`, `scalarAddDc`, and `renameArr`.
5. **Direct overrides:** Properties declared directly on the child entry override the merged base (setting a property to `null` deletes it).

---

## 7. `source_tier`, `canonical_slug`, and SHA-256 `content_hash` Deduplication

To keep search fast, clean, and free of duplicate reprints across 18+ books:

### `source_tier` (`0`–`3`)
| `source_tier` | Category | Examples |
|---|---|---|
| `0` | **Homebrew** | `HB`, `Homebrew`, `CUSTOM`, `upsert_homebrew` |
| `1` | **Core 2014** | `PHB`, `DMG`, `MM`, `SRD`, `SRD 5.1`, `BasicRules` |
| `2` | **Expanded Supplements** | `XGE`, `TCE`, `VGM`, `MTF`, `FTD`, `MPMM`, `ERLW`, `EGW`, `MOT`, `VRGR`, `SCC`, `AAG`, `BAM`, `BGG`, `BMT`, etc. (plus non-core `books.json` entries) |
| `3` | **Adventures & Other** | `LMoP`, `CoS`, `SKT`, `ToA`, `WDH`, `BGDIA`, `IDRotF`, `adventures.json`, etc. |

### `canonical_slug` & Reprint Collapsing
Every entry receives a deterministic `canonical_slug` (`slugifyCompendiumId(name, kind)`), indexed on `(kind, canonical_slug, source_tier)`. When `collapseReprints` is enabled (the default in `lookup_compendium` and `/api/compendium/search`), duplicate reprints sharing the same `(kind, canonical_slug)` collapse to the highest-priority tier (lowest `source_tier` integer), while preserving `reprintSources` on the search hit.

### SHA-256 `content_hash` Idempotent Deduplication
- **Pack-level skip-if-unchanged:** `computeFiveEToolsDirectoryHash` hashes the edition mode plus the relative paths and raw bytes of every discovered content and metadata file into a SHA-256 hex digest stored in `compendium_packs.content_hash`. Re-running `import-5etools.ts` skips unchanged packs in milliseconds unless `--force` is passed.
- **Browser-safe SHA-256:** `sha256Hex` in `packages/compendium` uses a pure-TypeScript implementation (zero `node:*` imports) so pack hashing also works in browser/IndexedDB environments.
- **Entry-level deduplication:** Within any pack save (`SqliteCampaignRepository.saveCompendiumPack`), entries are deduplicated on `(kind, id, pack_id)` before inserting into `compendium_entries` and `compendium_fts`.
