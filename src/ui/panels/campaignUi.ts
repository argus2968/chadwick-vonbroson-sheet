/**
 * Screen state of the Campaign panel that others may set: a ruling or house rule to bring into
 * view (search sets it, then opens the panel). Not part of the character.
 */
import { create } from 'zustand';

interface CampaignUi {
  /** Id of the ruling or house rule to show; the panel scrolls to it and marks it once. */
  focus: string | null;
  seq: number;
  setFocus(id: string | null): void;
}
export const useCampaignUi = create<CampaignUi>()((set) => ({
  focus: null,
  seq: 0,
  setFocus: (focus) => set((s) => ({ focus, seq: s.seq + 1 })),
}));
export const focusRuling = (id: string | null): void => useCampaignUi.getState().setFocus(id);
