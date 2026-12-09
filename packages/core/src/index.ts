/**
 * @chadwick/core — Pure-TS 2014–2023 5e Character Engine, Catalogs, Importers, Builder & UI-Meta.
 * Zero React, zero Zustand, zero DOM/DB dependencies.
 */

// 1. Character Model & Built-in 5e Catalogs
export * from './character/model';
export type { Campaign as CharacterCampaign } from './character/model';
export * from './character/model/mount';
export * from './character/model/catalog/classes';
export * from './character/model/catalog/campaign';
export * from './character/model/catalog/playbook';
export * from './character/model/catalog/presentation';
export * from './character/model/catalog/builder5e';
export * from './character/model/catalog/classRoadmap5e';
export * from './character/model/catalog/srd5eRulesText';
export {
  BACKGROUND_CATALOG,
  EXPANDED_SPELLS,
  FEAT_CATALOG,
  ICONIC_PRESETS,
  RACE_CATALOG,
  SUBCLASS_CATALOG,
  forgeCharacter,
  previewForgeMetrics,
  suggestedAbilitiesFor,
} from './character/model/catalog/expanded5e';
export type {
  BackgroundEntry,
  BookCode,
  ExpandedSpellEntry,
  FeatEntry,
  FeatSubChoiceKind,
  ForgeClassSlice,
  ForgeFeatChoice,
  ForgeSpec,
  IconicPreset,
  RaceClassicAsi,
  RaceEntry,
  SubclassEntry,
} from './character/model/catalog/expanded5e';

// 2. Character Engine, Commands, Registry, Rolls, Level-Up & Rest Preview
export * from './character/engine';
export type { CampaignView as CharacterCampaignView } from './character/engine';
export * from './character/engine/commands';
export * from './character/engine/commands/classes';
export * from './character/engine/registry';
export * from './character/engine/rolls';
export * from './character/engine/levelUp';
export * from './character/engine/restPreview';

// 3. Rules Text, Glossary, RichText & Search
export * from './character/rules';

// 4. Pure-TS Character Store, Generic Commands & Persistence
export * from './character/store';

// 5. Legacy Schema v1/v2 Migrator
export * from './legacy/types';
export * from './legacy/defaults';
export * from './legacy/parse';
export * from './legacy/migrate';

// 6. Multi-Format Importers & Node-Safe Exporters (explicit text list avoids `signed` & `diceText` collisions)
export * from './importers/importers';
export { buildDmMarkdown } from './export/markdown';
export type { DmMarkdownOptions } from './export/markdown';
export { derivedOf } from './export/derived';
export {
  COST_LABEL,
  RECHARGE_LABEL,
  SLOT_LABEL,
  SOURCE_KIND_LABEL,
  SOURCE_KIND_ORDER,
  capitalize,
  coinsText,
  diceText as formatDiceText,
  effectText,
  effectsSummary,
  fileStem,
  groupItems,
  humanize,
  itemWeightText,
  lb,
  plain,
  qtyName,
  rechargeLabel,
  sourceText,
  thousands,
  total,
  verdictWords,
  whereLabel,
} from './export/text';
export type { ItemGroup } from './export/text';
export {
  EMBED_ID,
  IMPORT_MAX_BYTES,
  PORTABLE_SOURCE_NAME,
  buildPortableHtml,
  embedJson,
  embeddedJsonFromHtml,
  isSelfContained,
  jsonFileName,
  markdownFileName,
  portableFileName,
  primeStorageFromEmbedded,
  readCharacterFile,
  readEmbeddedCharacter,
} from './export/portableHtml';
export type { CharacterFileLike, EmbeddedDocLike, FileImportResult } from './export/portableHtml';

// 7. Character Creation Studio Rules Engine (aliases `ABILITIES` -> `BUILDER_ABILITIES` to avoid collision)
export {
  ABILITIES as BUILDER_ABILITIES,
  ALIGNMENTS,
  ALL_BOOKS,
  DRAFT_STORAGE_KEY,
  EXTRA_LANGUAGES,
  POINT_BUY_COST,
  STANDARD_ARRAY,
  autoOptimizeDraft,
  buildRandomHeroDraft,
  characterToBuilderDraft,
  clearSavedDraft,
  computeAsiBonuses,
  computeFinalAbilities,
  computeGoldSpent,
  computeOriginBonuses,
  computeSkillState,
  countLevel1BonusFeats,
  createInitialDraft,
  draftToForgeSpec,
  getAllActiveFeatPicks,
  getClassChoiceQuotas,
  getSpellcastingSummary,
  isFlexibleOriginActive,
  loadSavedDraft,
  pointBuySpent,
  presetToBuilderDraft,
  pruneDraftForClasses,
  resolveDefaultPortraitForClass,
  saveDraft,
  setBuilderPortraitResolver,
  validateBuilderDraft,
} from './builder/builderTypes';
export type {
  AbilityMethod,
  AsiSlotPick,
  BuildIssue,
  BuilderDraft,
  ClassChoiceQuotas,
  EquipmentMode,
  PortraitResolver,
  SkillProvenanceState,
  SkillSourceTag,
  SpellcastingSummary,
} from './builder/builderTypes';

// 8. Pure UI-Meta (Semantic Color Territory & Tooltip Provenance)
export * from './ui-meta';

// 9. V2 Campaign Aggregate, Combat, Spatial, World Memory, Prompts, Command Bus, Wire Projection & Demo
export * from './combat/auditable';
export * from './combat/combatant';
export * from './combat/clock';
export * from './combat/encounter';
export * from './combat/reactions';
export * from './combat/tooltips';
export * from './spatial/types';
export * from './spatial/actions';
export * from './memory/types';
export * from './memory/world';
export * from './prompts/types';
export * from './campaign/types';
export * from './campaign/schema';
export * from './commands/undo';
export * from './commands/dispatch';
export * from './projection/viewer';
export * from './demo/tavernAmbush';

// Explicit V2 root types resolve TS2308 cleanly against legacy star exports (kept as CharacterCampaign / CharacterCampaignView)
export type { Campaign } from './campaign/types';
export type { CampaignView } from './projection/viewer';

