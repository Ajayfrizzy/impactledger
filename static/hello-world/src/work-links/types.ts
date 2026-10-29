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
  direction?: 'inward' | 'outward';
  sourceRelationshipType?: string;
  explanation?: string;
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

export interface ObservedRelationshipView {
  evidence: ImpactEvidence;
  relationship: {
    direction: 'inward' | 'outward';
    label: string;
    typeName: string;
    availability: EvidenceAvailability;
    target?: Omit<VisibleWorkItem, 'availability'>;
  };
}

export interface RelationshipEvidencePage {
  source: Omit<VisibleWorkItem, 'availability'>;
  values: ObservedRelationshipView[];
  nextCursor?: string;
  partial: boolean;
  limitations: string[];
}
