import type {
  EvidenceAvailability,
  ImpactEvidence,
  RelationshipIntent,
  VisibleWorkItem,
} from '../work-links/types';

export interface ExplicitAssociation {
  link: {
    id: string;
    relationshipIntent: RelationshipIntent;
    creatorAccountId: string;
    createdAt: string;
    updatedAt: string;
    version: number;
  };
  workItem: VisibleWorkItem;
  evidence: ImpactEvidence;
  explanation: string;
}

export interface EvidencePath {
  sourceWorkItem: Omit<VisibleWorkItem, 'availability'>;
  relationship: {
    direction: 'inward' | 'outward';
    label: string;
    typeName: string;
  };
  evidence: ImpactEvidence;
  explanation: string;
}

export interface ImpactFinding {
  classification: 'potential-review-candidate';
  workItem: Omit<VisibleWorkItem, 'availability'>;
  evidencePaths: EvidencePath[];
}

export interface ProjectFindingGroup {
  key: string;
  items: Array<{
    workItem: Omit<VisibleWorkItem, 'availability'>;
    appearanceTypes: Array<'explicit-association' | 'potential-review-candidate'>;
  }>;
}

export interface ImpactAssessment {
  decision: {
    id: string;
    title: string;
    status: string;
    projectKey?: string;
    version: number;
  };
  generatedAt: string;
  explicitAssociations: ExplicitAssociation[];
  relatedWorkItems: ImpactFinding[];
  projects: ProjectFindingGroup[];
  completeness: {
    processingState: 'complete' | 'partial';
    visibilityCoverage: 'current-viewer';
    globalCoverage: 'not-verifiable';
    /** Backward-compatible alias for processingState. */
    state: 'complete' | 'partial';
    limitations: string[];
    processedExplicitLinks: number;
    limits: {
      explicitWorkLinks: number;
      relationshipPagesPerLink: number;
      relationshipsPerLink: number;
      concurrentSources: number;
      targetHydrationConcurrencyPerSource: number;
      maximumConcurrentJiraRequests: number;
      relatedWorkItems: number;
      maximumJiraCalls: number;
    };
  };
}

export type AssessmentAvailability = EvidenceAvailability;
