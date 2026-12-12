/**
 * @table/engine — Pure-TS 2014–2023 D&D 5e Rules Engine, Campaign Aggregate,
 * Zero-Leak Player Projection, and Frozen Living Painting Contracts.
 *
 * ZERO Node, DOM, Electron, SQLite, or Three.js dependencies.
 */

// 1. Frozen Shared Contracts, Zero-Leak Player View & Solo Session Runners
export * from './contracts';
export type {
  ChoicePrompt,
  DamageType,
  LogEntry as StageLogEntry,
  PoolView,
  SessionHost as SessionHostClient,
} from './contracts';
export * from './playerView';
export * from './soloSession';

// 2. Character Model & Built-in 5e Catalogs
export * from './character/model';
export type {
  ActionCost as CharacterActionCost,
  Campaign as CharacterCampaign,
  LogEntry,
} from './character/model';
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

// 3. Character Engine, Commands, Registry, Rolls, Level-Up & Rest Preview
export * from './character/engine';
export type { CampaignView as CharacterCampaignView } from './character/engine';
export * from './character/engine/commands';
export * from './character/engine/commands/classes';
export * from './character/engine/registry';
export * from './character/engine/rolls';
export * from './character/engine/levelUp';
export * from './character/engine/restPreview';

// 4. Rules Text, Glossary, RichText & Search
export * from './character/rules';

// 5. Pure-TS Character Store & Persistence
export * from './character/store';

// 6. Multi-Format Importers & Node-Safe Exporters
export * from './importers/importers';
export { buildDmMarkdown } from './export/markdown';
export type { DmMarkdownOptions } from './export/markdown';
export { buildPortableHtml, embeddedJsonFromHtml } from './export/portableHtml';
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

// 7. Character Builder Engine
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

// 8. Campaign Aggregate, Combat, Spatial, World Memory, Prompts, Command Bus, Wire Projection & Demo
export * from './combat/metaTypes';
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
export type { ChoicePrompt as TableChoicePrompt } from './prompts/types';
export * from './campaign/types';
export * from './campaign/schema';
export * from './commands/undo';
export * from './commands/dispatch';
export * from './projection/viewer';
export * from './demo/tavernAmbush';

export type { Campaign } from './campaign/types';
export type { CampaignView } from './projection/viewer';
