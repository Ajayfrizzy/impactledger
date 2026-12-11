export type DecisionStatus = 'draft' | 'proposed' | 'approved' | 'superseded' | 'archived';

export interface Decision {
  id: string;
  title: string;
  description: string;
  rationale: string;
  projectKey?: string;
  status: DecisionStatus;
  ownerAccountId: string;
  createdByAccountId: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  supersededByDecisionId?: string;
  deletionState?: 'requested';
  deletionRequestedAt?: string;
  deletionRequestedByAccountId?: string;
}

export interface AuditEvent {
  id: string;
  decisionId: string;
  action:
    | 'decision.created'
    | 'decision.updated'
    | 'decision.transitioned'
    | 'decision.deletion-requested'
    | 'decision.deletion-cancelled'
    | 'decision.work-link.created'
    | 'decision.work-link.removed';
  actorAccountId: string;
  occurredAt: string;
  decisionVersion: number;
  workLinkId?: string;
  workLinkVersion?: number;
  changes: Record<string, { from: unknown; to: unknown }>;
}

export interface ResolverError {
  code: string;
  message: string;
  fieldErrors?: Record<string, string>;
}

export type ResolverResult<T> = { ok: true; data: T } | { ok: false; error: ResolverError };

export interface DecisionPage {
  values: Decision[];
  nextCursor?: string;
}

export interface DecisionDetail {
  workspaceRecoveryScope?: string;
  decision: Decision;
  capabilities: DecisionCapabilities;
  auditEvents: AuditEvent[];
  auditNextCursor?: string;
}

export interface DecisionCapabilities {
  canEditDecision: boolean;
  allowedTransitions: DecisionStatus[];
  canExportDecision: boolean;
  canExportFollowThrough?: boolean;
  canExportConsequences?: boolean;
  canCreateWorkLink: boolean;
  canRemoveWorkLink: boolean;
  canReactivateWorkLink: boolean;
  canRequestDeletionReview: boolean;
  canCancelDeletionReview: boolean;
}

export interface AuditPage {
  values: AuditEvent[];
  nextCursor?: string;
}

export interface MutationResult {
  decision: Decision;
  duplicate: boolean;
}

export interface DecisionFilters {
  status: '' | DecisionStatus;
  projectKey: string;
  ownedByMe: boolean;
}
