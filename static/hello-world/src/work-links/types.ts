export type RelationshipIntent = 'implements' | 'depends-on' | 'affected-by';
export type WorkLinkStatus = 'active' | 'removed';
export type EvidenceAvailability =
  'available' | 'permission-filtered' | 'missing' | 'provider-unavailable' | 'stale';

export interface WorkLink {
  id: string;
  decisionId: string;
  relationshipIntent: RelationshipIntent;
  creatorAccountId: string;
  status: WorkLinkStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  removedAt?: string;
  removedByAccountId?: string;
}

export interface VisibleWorkItem {
  availability: EvidenceAvailability;
  id?: string;
  key?: string;
  summary?: string;
  statusName?: string;
  projectKey?: string;
}

export interface ImpactEvidence {
  id: string;
  decisionId: string;
  predicate: string;
  evidenceClass: 'explicit-link' | 'observed-product-relationship' | 'derived-candidate';
  source: 'impactledger' | 'jira-rest';
  observedAt: string;
  availability: EvidenceAvailability;
  requiresConfirmation: boolean;
}

export interface WorkLinkView {
  link: WorkLink;
  workItem: VisibleWorkItem;
  evidence: ImpactEvidence;
}

export interface WorkLinkPage {
  values: WorkLinkView[];
  nextCursor?: string;
}

export interface WorkLinkMutationResult extends WorkLinkView {
  duplicate: boolean;
}
