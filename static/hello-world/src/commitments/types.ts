export type CommitmentStatus = 'assigned' | 'open' | 'submitted' | 'fulfilled' | 'cancelled';
export type Role = 'assignee' | 'reviewer';
export type ParticipantState = 'offered' | 'confirmed' | 'accepted' | 'withdrawn' | 'revoked';
export interface Commitment {
  id: string;
  decisionId: string;
  title: string;
  description?: string;
  dueDate?: string;
  assigneeAccountId: string;
  createdByAccountId: string;
  reviewerAccountId?: string;
  assigneeConsentCycle?: number;
  reviewerConsentCycle?: number;
  status: CommitmentStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  completionNote?: string;
  submittedByAccountId?: string;
  submittedAt?: string;
  reviewedByAccountId?: string;
  reviewedAt?: string;
  lastReason?: string;
  cancellationDisposition?: 'ordinary' | 'unverified-closure';
}
export interface Participant {
  id: string;
  decisionId: string;
  commitmentId: string;
  accountId: string;
  role: Role;
  state: ParticipantState;
  version: number;
  consentCycle: number;
  confirmedByAccountId?: string;
  createdAt: string;
  updatedAt: string;
}
export interface ParticipantEffect {
  participantAccountId: string;
  role: Role;
  fromState: ParticipantState | 'unset';
  toState: ParticipantState;
  fromVersion: number;
  toVersion: number;
  fromConsentCycle: number;
  toConsentCycle: number;
  cause:
    | 'offer'
    | 'confirm'
    | 'accept'
    | 'decline'
    | 'withdraw'
    | 'revoke'
    | 'reviewer-replacement'
    | 'reassign'
    | 'reopen'
    | 'initial-self-offer';
}
export interface CommitmentAudit {
  id: string;
  decisionId: string;
  commitmentId: string;
  action: string;
  actorAccountId: string;
  occurredAt: string;
  commitmentVersion: number;
  parentDecisionVersion: number;
  changes: Record<
    string,
    { from: string | number; to: string | number } | ParticipantEffect[] | true
  >;
}
export interface Page<T> {
  values: T[];
  nextCursor?: string;
}
export interface CommitmentMutation {
  commitment: Commitment;
  duplicate: boolean;
  historical: boolean;
}
export interface ParticipationMutation extends CommitmentMutation {
  participation: Participant;
  participantEffects: ParticipantEffect[];
}
export interface Progress {
  observedCount: number;
  counts: Record<CommitmentStatus, number>;
  cancellations: { ordinary: number; unverifiedClosure: number };
  observedRatio: number | null;
  pagesRead: number;
  observedAt: string;
  truncated: boolean;
  cursorLoop: boolean;
  coverage: 'bounded-observation';
  parentDrift: boolean;
}
export type JiraEvidence =
  | {
      availability: 'available';
      observedAt: string;
      workItem: {
        id: string;
        key: string;
        summary: string;
        statusName: string;
        projectKey: string;
      };
    }
  | { availability: 'unavailable' | 'provider-unavailable' | 'stale'; observedAt: string };
export interface MutationBase {
  decisionId: string;
  commitmentId: string;
  expectedDecisionVersion: number;
  expectedVersion: number;
  clientRequestId: string;
}
export interface ConsentVersion {
  expectedParticipationVersion: number;
  expectedConsentCycle: number;
}
export type ActInput = MutationBase &
  (
    | ({ action: 'accept' } & ConsentVersion)
    | ({ action: 'decline'; reason: string } & ConsentVersion)
    | ({ action: 'submit'; completionNote: string; evidenceWorkLinkId?: string } & ConsentVersion)
    | ({ action: 'reassign'; assigneeAccountId: string; reason: string } & ConsentVersion)
    | ({ action: 'accept-completion' } & Partial<ConsentVersion>)
    | ({ action: 'reject-completion'; reason: string } & Partial<ConsentVersion>)
    | {
        action: 'cancel';
        reason: string;
        cancellationDisposition: 'ordinary' | 'unverified-closure';
      }
    | { action: 'reopen'; reason: string }
  );
export type ParticipationInput = MutationBase &
  ConsentVersion & { role: Role } & (
    | { action: 'offer' | 'accept-review' }
    | { action: 'withdraw'; reason: string }
    | { action: 'confirm'; participantAccountId: string; reason?: string }
    | { action: 'revoke'; participantAccountId: string; reason: string }
  );
export interface ScopePatch {
  title?: string;
  description?: string | null;
  dueDate?: string | null;
  evidenceWorkLinkId?: string | null;
}
export interface CreateInput {
  decisionId: string;
  expectedDecisionVersion: number;
  clientRequestId: string;
  title: string;
  description?: string;
  dueDate?: string;
  assigneeAccountId: string;
  evidenceWorkLinkId?: string;
}
