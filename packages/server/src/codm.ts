import { randomUUID } from 'node:crypto';
import type {
  ActionActor,
  Campaign,
  CampaignCommand,
  DispatchOutcome,
  PendingAiAction,
} from '@chadwick/core';
import type { CoDmDecisionRequest, CoDmResolution } from '@chadwick/mcp';

export interface CoDmQueueItemPayload {
  pendingId: string;
  id: string;
  toolName: string;
  tool: string;
  summary: string;
  args: Record<string, unknown>;
  createdAt: number;
}

export interface CoDmBroadcastCallbacks {
  getCampaign(campaignId: string): Promise<Campaign | null>;
  dispatchAndPersist(
    campaignId: string,
    command: CampaignCommand,
    actor?: ActionActor,
  ): Promise<DispatchOutcome>;
  emitToGm(campaignId: string, frame: Record<string, unknown>): void;
}

interface PendingWaiter {
  campaignId: string;
  action: PendingAiAction;
  resolve: (result: { resolution: CoDmResolution; pendingAction?: PendingAiAction }) => void;
  timeoutId: ReturnType<typeof setTimeout>;
}

export class CoDmQueueManager {
  private readonly waiters = new Map<string, PendingWaiter>();
  private readonly callbacks: CoDmBroadcastCallbacks;
  private readonly timeoutMs: number;

  constructor(callbacks: CoDmBroadcastCallbacks, timeoutMs = 120_000) {
    this.callbacks = callbacks;
    this.timeoutMs = timeoutMs;
  }

  public async requestApproval(
    campaignId: string,
    req: Omit<CoDmDecisionRequest, 'pendingId'>,
  ): Promise<{ resolution: CoDmResolution; pendingAction?: PendingAiAction }> {
    const pendingId = `codm_${randomUUID().slice(0, 12)}`;
    const now = Date.now();

    const enqueueOutcome = await this.callbacks.dispatchAndPersist(
      campaignId,
      {
        type: 'co_dm:enqueue',
        id: pendingId,
        toolName: req.toolName,
        summary: req.summary,
        args: req.args,
      },
      { role: 'gm' },
    );

    if (!enqueueOutcome.ok) {
      return {
        resolution: {
          decision: 'reject',
          pendingId,
          reason: enqueueOutcome.error ?? 'Failed to enqueue Co-DM action',
        },
      };
    }

    const queueSnapshot = enqueueOutcome.campaign.pendingAiActions ?? [];
    const pendingAction: PendingAiAction =
      queueSnapshot.find((item: PendingAiAction) => item.id === pendingId) ?? {
        id: pendingId,
        toolName: req.toolName,
        summary: req.summary,
        args: req.args,
        createdAt: now,
        status: 'pending',
      };

    const queueItem: CoDmQueueItemPayload = {
      pendingId,
      id: pendingId,
      toolName: req.toolName,
      tool: req.toolName,
      summary: req.summary,
      args: req.args,
      createdAt: pendingAction.createdAt,
    };

    const pendingItems = queueSnapshot
      .filter((item: PendingAiAction) => item.status === 'pending')
      .map((item: PendingAiAction) => ({
        pendingId: item.id,
        id: item.id,
        toolName: item.toolName,
        tool: item.toolName,
        summary: item.summary,
        args: item.args,
        createdAt: item.createdAt,
      }));

    // Broadcast co_dm:queue ONLY to GM clients
    this.callbacks.emitToGm(campaignId, {
      type: 'co_dm:queue',
      pendingId,
      action: queueItem,
      pending: pendingItems,
      queue: queueSnapshot,
    });

    return await new Promise<{ resolution: CoDmResolution; pendingAction?: PendingAiAction }>((resolve) => {
      const timeoutId = setTimeout(() => {
        if (!this.waiters.has(pendingId)) return;
        this.waiters.delete(pendingId);
        void this.callbacks
          .dispatchAndPersist(
            campaignId,
            {
              type: 'co_dm:resolve',
              actionId: pendingId,
              decision: 'reject',
              rejectionReason: 'Timed out waiting for Co-DM decision',
            },
            { role: 'gm' },
          )
          .catch(() => {});
        resolve({
          resolution: {
            decision: 'reject',
            pendingId,
            reason: 'Timed out waiting for Co-DM decision',
          },
          pendingAction,
        });
      }, this.timeoutMs);

      this.waiters.set(pendingId, {
        campaignId,
        action: pendingAction,
        resolve,
        timeoutId,
      });
    });
  }

  public async decide(
    campaignId: string,
    input: {
      pendingId: string;
      decision: 'approve' | 'edit' | 'reject';
      editedArgs?: Record<string, unknown>;
      reason?: string;
    },
  ): Promise<{ ok: true; pendingId: string } | { ok: false; code: string; error: string }> {
    const waiter = this.waiters.get(input.pendingId);
    const campaign = await this.callbacks.getCampaign(campaignId);
    const queuedInCampaign = campaign?.pendingAiActions.find(
      (item: PendingAiAction) => item.id === input.pendingId && item.status === 'pending',
    );

    if (!waiter && !queuedInCampaign) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Pending Co-DM action '${input.pendingId}' not found or already resolved.`,
      };
    }

    if (waiter && waiter.campaignId !== campaignId) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: `Pending Co-DM action '${input.pendingId}' does not belong to this campaign.`,
      };
    }

    if (waiter) {
      clearTimeout(waiter.timeoutId);
      this.waiters.delete(input.pendingId);
    }

    const outcome = await this.callbacks.dispatchAndPersist(
      campaignId,
      {
        type: 'co_dm:resolve',
        actionId: input.pendingId,
        decision: input.decision,
        ...(input.editedArgs ? { editedArgs: input.editedArgs } : {}),
        ...(input.reason ? { rejectionReason: input.reason } : {}),
      },
      { role: 'gm' },
    );

    if (!outcome.ok && !waiter) {
      return {
        ok: false,
        code: 'INVALID_DECISION',
        error: outcome.error ?? 'Co-DM decision rejected by engine',
      };
    }

    const updatedCampaign = await this.callbacks.getCampaign(campaignId);
    const nextQueue = updatedCampaign?.pendingAiActions ?? [];
    const nextPending = nextQueue
      .filter((item: PendingAiAction) => item.status === 'pending')
      .map((item: PendingAiAction) => ({
        pendingId: item.id,
        id: item.id,
        toolName: item.toolName,
        tool: item.toolName,
        summary: item.summary,
        args: item.args,
        createdAt: item.createdAt,
      }));
    this.callbacks.emitToGm(campaignId, {
      type: 'co_dm:queue',
      pendingId: input.pendingId,
      decision: input.decision,
      pending: nextPending,
      queue: nextQueue,
    });

    if (waiter) {
      if (input.decision === 'approve') {
        waiter.resolve({
          resolution: { decision: 'approve', pendingId: input.pendingId },
          pendingAction: waiter.action,
        });
      } else if (input.decision === 'edit') {
        waiter.resolve({
          resolution: {
            decision: 'edit',
            pendingId: input.pendingId,
            editedArgs: input.editedArgs ?? waiter.action.args ?? {},
          },
          pendingAction: waiter.action,
        });
      } else {
        waiter.resolve({
          resolution: {
            decision: 'reject',
            pendingId: input.pendingId,
            reason: input.reason ?? 'Rejected by human GM',
          },
          pendingAction: waiter.action,
        });
      }
    }

    return { ok: true, pendingId: input.pendingId };
  }

  public disposeAll(reason = 'Server shutting down'): void {
    for (const [pendingId, waiter] of this.waiters.entries()) {
      clearTimeout(waiter.timeoutId);
      waiter.resolve({
        resolution: {
          decision: 'reject',
          pendingId,
          reason,
        },
        pendingAction: waiter.action,
      });
    }
    this.waiters.clear();
  }
}
