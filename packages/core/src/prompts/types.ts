/**
 * Two-Way Table Prompts (all 5 variants) and Human Co-DM Approval Queue types.
 * 100% pure ES2023 TypeScript.
 */
import type { AbilityKey, DamageType, SkillKey } from '../character/model/types';
import type { EligibleReaction, ReactionId } from '../combat/reactions';

export type TablePromptStatus = 'open' | 'resolved' | 'dismissed';

export interface PromptResponse {
  id: string;
  at: number;
  heroId: string;
  combatantId?: string;
  action: 'reaction' | 'pass' | 'roll' | 'choose';
  reactionId?: ReactionId;
  slotLevel?: number;
  rollTotal?: number;
  d20s?: number[];
  choiceId?: string;
  verdict?: string;
  note?: string;
}

export interface TablePromptBase {
  id: string;
  createdAt: number;
  status: TablePromptStatus;
  visibility: 'party' | 'gm';
  privateToTargets?: boolean;
  title: string;
  description?: string;
  targetHeroIds: string[];
  targetCombatantIds: string[];
  eligibleReactions: EligibleReaction[];
  responses: PromptResponse[];
  gmNotes?: string;
}

export interface IncomingAttackPrompt extends TablePromptBase {
  kind: 'incoming_attack';
  attackerId: string | null;
  attackerName: string;
  targetId: string;
  targetName: string;
  attackName: string;
  attackKind: 'melee' | 'ranged' | 'spell';
  attackRoll: number;
  toHitBonus?: number;
  isCrit: boolean;
  isMagicMissile?: boolean;
  pendingDamage: number;
  damageType: DamageType;
  isMagical?: boolean;
  isSilvered?: boolean;
  isAdamantine?: boolean;
  applied?: boolean;
}

export interface SavingThrowPrompt extends TablePromptBase {
  kind: 'saving_throw';
  sourceId?: string | null;
  sourceName?: string;
  ability: AbilityKey;
  dc?: number;
  dcVisible?: boolean;
  halfOnSuccess?: boolean;
  damageFormula?: string;
  damageType?: DamageType;
  onFailEffect?: string;
}

export interface SkillCheckPrompt extends TablePromptBase {
  kind: 'skill_check';
  skill?: SkillKey;
  ability: AbilityKey;
  dc?: number;
  dcVisible?: boolean;
  stakes?: string;
}

export interface ConcentrationSavePrompt extends TablePromptBase {
  kind: 'concentration_save';
  combatantId: string;
  spellId: string;
  spellName: string;
  damageTaken: number;
  dc: number;
}

export interface ChoicePromptOption {
  id: string;
  label: string;
  description?: string;
}

export interface ChoicePrompt extends TablePromptBase {
  kind: 'choice';
  options: ChoicePromptOption[];
  allowMultiple?: boolean;
}

export type TablePrompt =
  | IncomingAttackPrompt
  | SavingThrowPrompt
  | SkillCheckPrompt
  | ConcentrationSavePrompt
  | ChoicePrompt;

export type PendingAiActionStatus = 'pending' | 'approved' | 'edited' | 'rejected';

export interface PendingAiAction {
  id: string;
  createdAt: number;
  toolName: string;
  summary: string;
  args: Record<string, unknown>;
  status: PendingAiActionStatus;
  clientId?: string;
  decidedAt?: number;
  decidedBy?: string;
  rejectionReason?: string;
}
