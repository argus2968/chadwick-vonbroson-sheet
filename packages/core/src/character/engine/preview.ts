/**
 * What a command would do, without doing it: runs the registered rules command on a copy of the
 * character (no store, no log, no undo step) and returns the copy. Panels use it to show, before a
 * press, what a switch or an edit would change; a remote caller can use it the same way.
 * Any character, any command of `SheetCommands`.
 */
import type { Character } from '../model/types';
import { rulesCommand, type SheetCommands } from './commands';
import { applyCommand } from './commands/support';
import type { RuleWarning } from '../store/commands';

const PREVIEW_CTX = { now: 0, rng: () => 0.5 };

export type CommandPreview = { ok: true; character: Character; text: string | null; warnings: RuleWarning[] } | { ok: false; error: string };

export function previewCommand<K extends keyof SheetCommands>(character: Character, name: K, args: Parameters<SheetCommands[K]>[0]): CommandPreview {
  const res = applyCommand(character, rulesCommand(name, args), PREVIEW_CTX);
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, character: res.character, text: res.text, warnings: res.warnings ?? [] };
}
