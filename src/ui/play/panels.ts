import type { PanelId } from '../view/controller';

export const PANELS: { id: PanelId; name: string; hotkey: string }[] = [
  { id: 'inventory', name: 'Inventory', hotkey: 'I' },
  { id: 'spells', name: 'Spells', hotkey: 'S' },
  { id: 'features', name: 'Features', hotkey: 'F' },
  { id: 'campaign', name: 'Campaign', hotkey: 'J' },
  { id: 'levels', name: 'Levels', hotkey: 'L' },
  { id: 'sheet', name: 'Classic sheet', hotkey: 'C' },
];
