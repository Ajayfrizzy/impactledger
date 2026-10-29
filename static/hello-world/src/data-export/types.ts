export type ExportAvailability = 'available' | 'permission-filtered' | 'provider-unavailable';

export interface DecisionDataExport {
  schemaVersion: 'impactledger.decision-export.v1';
  exportId: string;
  generatedAt: string;
  scope: {
    type: 'single-decision';
    decisionId: string;
    requestedByAccountId: string;
    authorization: 'owner-or-creator';
    excludedCategories: string[];
  };
  decision: {
    classification: 'customer-authored-and-lifecycle';
    id: string;
    title: string;
    status: string;
    version: number;
  };
  deletionReview: {
    classification: 'historical-operational-evidence';
    state: 'none' | 'requested';
    requestedAt?: string;
    requestedByAccountId?: string;
    physicalErasurePerformed: false;
  };
  auditHistory: {
    classification: 'historical-operational-evidence';
    order: string;
    records: object[];
  };
  workLinks: {
    classification: 'stored-explicit-associations-with-live-jira-hydration';
    order: string;
    records: Array<{ availability: ExportAvailability; [key: string]: unknown }>;
  };
  completeness: {
    complete: false;
    coverage: 'all-pages-read' | 'bounded-partial';
    snapshotConsistency: 'best-effort-non-transactional';
    allAvailablePagesRead: boolean;
    payloadTruncated?: boolean;
    returned: { auditEvents: number; workLinks: number };
    omitted: {
      permissionFilteredWorkLinks: number;
      providerUnavailableWorkLinks: number;
      internalMutationRecords: 'all';
      payloadTruncatedAuditEvents?: number;
      payloadTruncatedWorkLinks?: number;
    };
    limitations: string[];
  };
  warnings: string[];
}
