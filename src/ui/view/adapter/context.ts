/**
 * Roll ids of the view and the engine's roll contexts, both ways. A RollSpec's `id` names the roll;
 * the engine plans it from the matching RollContext. The ids are the ones the tooltips already
 * read ("save:STR", "skill:Sleight of Hand", "tool:thieves-tools", "attack:atk-bb", "initiative").
 */
import { SKILLS } from '../../../model/catalog/rules';
import type { AbilityKey, SkillKey } from '../../../model/types';
import type { RollContext } from '../../../engine/types';

const ABILITY: AbilityKey[] = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
const isAbility = (s: string): s is AbilityKey => (ABILITY as string[]).includes(s);

export const rollId = {
  check: (a: AbilityKey) => `check:${a}`,
  save: (a: AbilityKey) => `save:${a}`,
  skill: (key: SkillKey) => `skill:${SKILLS.find((s) => s.key === key)?.name ?? key}`,
  tool: (toolId: string) => `tool:${toolId}`,
  attack: (attackId: string) => `attack:${attackId}`,
  initiative: 'initiative',
  concentration: 'save:concentration',
  deathSave: 'death-save',
  spellAttack: 'spell-attack',
  mountAttack: 'mount:attack',
  mountSave: (a?: AbilityKey) => (a ? `mount:save:${a}` : 'mount:save'),
};

/** The engine context of a view roll id, or null for an id the engine does not know. */
export function contextOf(id: string): RollContext | null {
  if (id === 'initiative') return { kind: 'initiative' };
  if (id === 'save:concentration') return { kind: 'save', ability: 'CON', versus: 'concentration' };
  if (id === 'death-save') return { kind: 'death-save' };
  if (id === 'spell-attack') return { kind: 'spell-attack' };
  if (id === 'mount:attack') return { kind: 'mount-attack' };
  if (id === 'mount:save') return { kind: 'mount-save' };
  const at = id.indexOf(':');
  if (at < 0) return null;
  const kind = id.slice(0, at);
  const rest = id.slice(at + 1);
  switch (kind) {
    case 'check':
      return isAbility(rest) ? { kind: 'ability', ability: rest } : null;
    case 'save':
      return isAbility(rest) ? { kind: 'save', ability: rest } : null;
    case 'skill': {
      const skill = SKILLS.find((s) => s.name === rest || s.key === rest);
      return skill ? { kind: 'skill', skill: skill.key } : null;
    }
    case 'tool':
      return { kind: 'tool', toolId: rest };
    case 'attack':
      return { kind: 'attack', attackId: rest };
    case 'mount': {
      const ab = rest.startsWith('save:') ? rest.slice(5) : '';
      return isAbility(ab) ? { kind: 'mount-save', ability: ab } : null;
    }
    default:
      return null;
  }
}
