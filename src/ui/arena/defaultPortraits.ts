/**
 * Optional built-in character portrait registry.
 * Keyed strictly by normalized display name so custom/universal characters
 * automatically render the dynamic Monogram Crest + F2 portrait uploader,
 * while Chadwick opens with his bespoke Hades II × Spider-Verse portrait.
 */
import chadwickPortrait from '../../assets/chadwick-portrait.webp';

const DEFAULT_PORTRAITS: Record<string, string> = {
  'chadwick vonbroson': chadwickPortrait,
};

export function defaultPortraitFor(name: string): string | null {
  return DEFAULT_PORTRAITS[name.trim().toLowerCase()] ?? null;
}
