/**
 * Pure JSON-Serializable Undo/Redo & Patch Replay for Schema v4 `Campaign`.
 * Immer `enablePatches()` is activated at module top-level so Undo/Redo works standalone.
 * Patches apply strictly to domain fields (never `eventLog`, `undoCursor`, or `lastEventSeq`).
 * 100% pure ES2023 TypeScript.
 */
import { applyPatches, enablePatches } from 'immer';
import type { Patch } from 'immer';
import type { Campaign, CampaignEvent, CampaignPatch } from '../campaign/types';

enablePatches();

export function canUndo(campaign: Campaign): boolean {
  return campaign.undoCursor > 0 && campaign.eventLog.length > 0;
}

export function canRedo(campaign: Campaign): boolean {
  return campaign.undoCursor < campaign.eventLog.length;
}

/**
 * Ensures every Immer `Patch` is 100% JSON-serializable with zero `undefined` values
 * (converting any `{ op: 'replace', value: undefined }` into `{ op: 'remove' }`).
 */
export function sanitizePatches(patches: readonly Patch[]): CampaignPatch[] {
  const out: CampaignPatch[] = [];
  for (const p of patches) {
    if (p.op === 'remove') {
      out.push({ op: 'remove', path: [...p.path] });
    } else if (p.value === undefined) {
      if (p.op === 'replace') {
        out.push({ op: 'remove', path: [...p.path] });
      }
      // Omit `{ op: 'add', value: undefined }` no-ops
    } else {
      out.push({
        op: p.op,
        path: [...p.path],
        value: JSON.parse(JSON.stringify(p.value)),
      });
    }
  }
  return out;
}

/**
 * Reverts `steps` events (default 1) using stored `inversePatches` strictly on domain fields,
 * preserving `eventLog`, `lastEventSeq`, and advancing `undoCursor` backward.
 * Survives `JSON.parse(JSON.stringify(campaign))` 100% losslessly.
 */
export function undoCampaign(campaign: Campaign, steps = 1): Campaign {
  const count = Math.max(0, Math.min(campaign.undoCursor, Math.floor(steps)));
  if (count === 0) return campaign;

  let currentState = campaign;
  let cursor = campaign.undoCursor;

  for (let i = 0; i < count; i++) {
    const ev = campaign.eventLog[cursor - 1];
    if (!ev) break;
    if (ev.inversePatches.length > 0) {
      currentState = applyPatches(currentState, ev.inversePatches as Patch[]);
    }
    cursor -= 1;
  }

  return {
    ...currentState,
    eventLog: campaign.eventLog,
    undoCursor: cursor,
    ...(campaign.lastEventSeq !== undefined ? { lastEventSeq: campaign.lastEventSeq } : {}),
  };
}

/**
 * Re-applies `steps` undone events (default 1) using stored `forwardPatches` strictly on domain fields,
 * preserving `eventLog`, `lastEventSeq`, and advancing `undoCursor` forward.
 */
export function redoCampaign(campaign: Campaign, steps = 1): Campaign {
  const available = Math.max(0, campaign.eventLog.length - campaign.undoCursor);
  const count = Math.max(0, Math.min(available, Math.floor(steps)));
  if (count === 0) return campaign;

  let currentState = campaign;
  let cursor = campaign.undoCursor;

  for (let i = 0; i < count; i++) {
    const ev = campaign.eventLog[cursor];
    if (!ev) break;
    if (ev.forwardPatches.length > 0) {
      currentState = applyPatches(currentState, ev.forwardPatches as Patch[]);
    }
    cursor += 1;
  }

  return {
    ...currentState,
    eventLog: campaign.eventLog,
    undoCursor: cursor,
    ...(campaign.lastEventSeq !== undefined ? { lastEventSeq: campaign.lastEventSeq } : {}),
  };
}

/**
 * Fast O(N) patch replay from a `baseCampaign` across an ordered array of `CampaignEvent`s
 * (matches M2 SQLite `campaign_events.forward_patch_json` reconstruction; zero RNG required).
 */
export function replayPatches(
  baseCampaign: Campaign,
  events: readonly CampaignEvent[],
  upToCursor?: number,
): Campaign {
  const limit = upToCursor === undefined ? events.length : Math.max(0, Math.min(events.length, Math.floor(upToCursor)));
  let state = baseCampaign;
  let maxSeq = baseCampaign.lastEventSeq ?? 0;

  for (let i = 0; i < limit; i++) {
    const ev = events[i];
    if (!ev) break;
    if (ev.forwardPatches.length > 0) {
      state = applyPatches(state, ev.forwardPatches as Patch[]);
    }
    if (ev.seq > maxSeq) maxSeq = ev.seq;
  }

  return {
    ...state,
    eventLog: [...events],
    undoCursor: limit,
    lastEventSeq: maxSeq,
  };
}
