import { InMemoryDecisionRepository } from '../decisions/in-memory-repository.mjs';
import { AllowProjectAuthorizer } from '../decisions/project-authorizer.mjs';
import { createDecisionService } from '../decisions/service.mjs';
import { createDecisionExportService } from '../export/service.mjs';
import { createImpactAssessmentService } from '../impact-assessment/service.mjs';
import { JiraWorkItemProvider } from '../work-links/jira-work-item-provider.mjs';
import { createWorkLinkService } from '../work-links/service.mjs';

export const DEMO_ACTORS = Object.freeze({
  owner: 'demo-account-owner',
  viewer: 'demo-account-viewer',
});

export const DEMO_INSTALLATIONS = Object.freeze({
  primary: 'demo-installation-primary',
  isolated: 'demo-installation-isolated',
});

const DEMO_ISSUES = Object.freeze({
  10001: {
    id: '10001',
    key: 'OPS-101',
    summary: 'Roll out the shared incident workflow',
    statusName: 'In Progress',
    projectKey: 'OPS',
    links: [
      {
        id: 'jira-link-visible-1',
        type: {
          id: '10000',
          name: 'Blocks',
          inward: 'is blocked by',
          outward: 'blocks',
        },
        outwardIssue: { id: '10002' },
      },
      {
        id: 'jira-link-protected-1',
        type: {
          id: '10001',
          name: 'Relates',
          inward: 'relates to',
          outward: 'relates to',
        },
        outwardIssue: { id: '10003' },
      },
    ],
  },
  10002: {
    id: '10002',
    key: 'WEB-204',
    summary: 'Update the customer status experience',
    statusName: 'To Do',
    projectKey: 'WEB',
    links: [],
  },
  10003: {
    id: '10003',
    key: 'SEC-9',
    summary: 'Fictional restricted security work',
    statusName: 'Restricted',
    projectKey: 'SEC',
    links: [],
  },
  10004: {
    id: '10004',
    key: 'FIN-301',
    summary: 'Coordinate billing communications',
    statusName: 'In Review',
    projectKey: 'FIN',
    links: [
      {
        id: 'jira-link-overlap-1',
        type: {
          id: '10002',
          name: 'Relates',
          inward: 'relates to',
          outward: 'relates to',
        },
        outwardIssue: { id: '10002' },
      },
      {
        id: 'jira-link-data-1',
        type: {
          id: '10003',
          name: 'Blocks',
          inward: 'is blocked by',
          outward: 'blocks',
        },
        outwardIssue: { id: '10005' },
      },
    ],
  },
  10005: {
    id: '10005',
    key: 'DATA-88',
    summary: 'Update reporting event contracts',
    statusName: 'To Do',
    projectKey: 'DATA',
    links: [],
  },
});

function response(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    async json() {
      return structuredClone(body);
    },
  };
}

function resolverRequest(payload, accountId, installationId) {
  return { payload, context: { accountId, installationId } };
}

class LocalJiraTransport {
  failNextRelationshipRead = false;
  visibility = new Map();
  requestGates = new Map();

  constructor() {
    this.reset();
  }

  reset() {
    for (const gates of this.requestGates.values()) {
      for (const gate of gates) gate.release();
    }
    this.failNextRelationshipRead = false;
    this.requestGates = new Map();
    this.visibility = new Map([
      [DEMO_ACTORS.owner, new Set(['10001', '10002', '10004', '10005'])],
      [DEMO_ACTORS.viewer, new Set(['10001'])],
    ]);
  }

  forActor(accountId) {
    const requestJira = (endpoint) => this.#requestJira(accountId, endpoint);
    return {
      // This closure is immutable for the lifetime of the simulated request.
      // A concurrent request cannot replace the account used by asUser().
      asUser() {
        return { requestJira };
      },
    };
  }

  holdNextRequest(accountId) {
    let markStarted;
    let release;
    const started = new Promise((resolve) => {
      markStarted = resolve;
    });
    const waiting = new Promise((resolve) => {
      release = resolve;
    });
    const gates = this.requestGates.get(accountId) ?? [];
    gates.push({ markStarted, release, waiting });
    this.requestGates.set(accountId, gates);
    return { started, release };
  }

  async #requestJira(accountId, endpoint) {
    const gates = this.requestGates.get(accountId);
    const gate = gates?.shift();
    if (gates?.length === 0) this.requestGates.delete(accountId);
    if (gate) {
      gate.markStarted();
      await gate.waiting;
    }

    const value = String(endpoint);
    const match = value.match(/\/rest\/api\/3\/issue\/([^?]+)/);
    const reference = decodeURIComponent(match?.[1] ?? '');
    const issue = Object.values(DEMO_ISSUES).find(
      (candidate) => candidate.id === reference || candidate.key === reference,
    );
    const asksForRelationships = value.includes('issuelinks');
    if (asksForRelationships && this.failNextRelationshipRead) {
      this.failNextRelationshipRead = false;
      return response(503, {});
    }
    if (!issue || !this.visibility.get(accountId)?.has(issue.id)) {
      // This deliberately mirrors Jira's ambiguous hidden-or-missing response.
      return response(404, {});
    }
    return response(200, {
      id: issue.id,
      key: issue.key,
      fields: {
        summary: issue.summary,
        status: { name: issue.statusName },
        project: { key: issue.projectKey },
        ...(asksForRelationships ? { issuelinks: issue.links } : {}),
      },
    });
  }
}

function localRoute(strings, ...values) {
  return strings.reduce((result, part, index) => result + part + (values[index] ?? ''), '');
}

export class LocalDemoHarness {
  constructor({ admission } = {}) {
    this.admission = admission;
    this.jira = new LocalJiraTransport();
    this.reset();
  }

  reset() {
    this.jira.reset();
    this.repository = new InMemoryDecisionRepository();
    let tick = 0;
    this.now = () => `2026-10-29T12:00:${String(tick++).padStart(2, '0')}.000Z`;
    this.decisionService = createDecisionService({
      admission: this.admission,
      repository: this.repository,
      projectAuthorizer: new AllowProjectAuthorizer(),
      now: this.now,
    });
  }

  revokeIssue(accountId, issueId) {
    this.jira.visibility.get(accountId)?.delete(issueId);
  }

  failNextRelationshipRead() {
    this.jira.failNextRelationshipRead = true;
  }

  holdNextJiraRequest(accountId) {
    return this.jira.holdNextRequest(accountId);
  }

  async invoke(
    resolver,
    payload,
    { accountId = DEMO_ACTORS.owner, installationId = DEMO_INSTALLATIONS.primary } = {},
  ) {
    const request = resolverRequest(payload, accountId, installationId);
    // Constructing the provider at the request boundary mirrors Forge's
    // request-scoped identity: every asUser() call closes over this account.
    const workLinkService = createWorkLinkService({
      admission: this.admission,
      repository: this.repository,
      workItemProvider: new JiraWorkItemProvider({
        apiClient: this.jira.forActor(accountId),
        routeBuilder: localRoute,
      }),
      now: this.now,
    });
    const impactAssessmentService = createImpactAssessmentService({
      admission: this.admission,
      repository: this.repository,
      workItemProvider: new JiraWorkItemProvider({
        apiClient: this.jira.forActor(accountId),
        routeBuilder: localRoute,
      }),
      now: this.now,
    });
    const decisionExportService = createDecisionExportService({
      admission: this.admission,
      repository: this.repository,
      workItemProvider: new JiraWorkItemProvider({
        apiClient: this.jira.forActor(accountId),
        routeBuilder: localRoute,
      }),
      now: this.now,
    });
    const handlers = {
      createDecision: () => this.decisionService.createDecision(request),
      listDecisions: () => this.decisionService.listDecisions(request),
      getDecision: () => this.decisionService.getDecision(request),
      listDecisionAudit: () => this.decisionService.listDecisionAudit(request),
      updateDecision: () => this.decisionService.updateDecision(request),
      transitionDecision: () => this.decisionService.transitionDecision(request),
      requestDecisionDeletion: () => this.decisionService.requestDecisionDeletion(request),
      cancelDecisionDeletion: () => this.decisionService.cancelDecisionDeletion(request),
      createDecisionWorkLink: () => workLinkService.createWorkLink(request),
      listDecisionWorkLinks: () => workLinkService.listWorkLinks(request),
      getDecisionWorkLink: () => workLinkService.getWorkLink(request),
      listDecisionRelationshipEvidence: () => workLinkService.listRelationshipEvidence(request),
      removeDecisionWorkLink: () => workLinkService.removeWorkLink(request),
      generateDecisionImpactAssessment: () =>
        impactAssessmentService.generateImpactAssessment(request),
      exportDecisionData: () => decisionExportService.exportDecision(request),
    };
    if (!handlers[resolver]) throw new Error(`Unknown local demo resolver: ${resolver}`);
    return handlers[resolver]();
  }
}

export function createLocalDemoHarness(options) {
  return new LocalDemoHarness(options);
}
