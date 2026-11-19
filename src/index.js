import { createAdmittedResolver } from './admission/boundary.mjs';
import { createCommitmentObservationService } from './commitments/observation-service.mjs';
import { registerCommitmentObservationResolvers } from './commitments/observation-resolvers.mjs';
import { ForgeCommitmentLifecycleRepository } from './commitments/lifecycle-repository.mjs';
import { createCommitmentLifecycleService } from './commitments/lifecycle-service.mjs';
import { ForgeCommitmentRepository } from './commitments/forge-repository.mjs';
import { createCommitmentService } from './commitments/service.mjs';
import Resolver from '@forge/resolver';
import { ForgeDecisionRepository } from './decisions/forge-repository.mjs';
import { JiraProjectAuthorizer } from './decisions/project-authorizer.mjs';
import { createDecisionService } from './decisions/service.mjs';
import { getText } from './get-text.mjs';
import { createDecisionExportService } from './export/service.mjs';
import { createImpactAssessmentService } from './impact-assessment/service.mjs';
import { JiraWorkItemProvider } from './work-links/jira-work-item-provider.mjs';
import { createWorkLinkService } from './work-links/service.mjs';

const resolver = createAdmittedResolver(new Resolver());

// Keep this resolver key stable because the Custom UI invokes it by name.
// The implementation lives in a small dependency-free module so its public
// contract can be verified locally without emulating the Forge runtime.
resolver.define('getText', getText);

const repository = new ForgeDecisionRepository();
const decisionService = createDecisionService({
  repository,
  projectAuthorizer: new JiraProjectAuthorizer(),
});

const workLinkService = createWorkLinkService({
  repository,
  workItemProvider: new JiraWorkItemProvider(),
});
const impactAssessmentService = createImpactAssessmentService({
  repository,
  workItemProvider: new JiraWorkItemProvider(),
});
const decisionExportService = createDecisionExportService({
  repository,
  workItemProvider: new JiraWorkItemProvider(),
});

resolver.define('createDecision', (request) => decisionService.createDecision(request));
resolver.define('listDecisions', (request) => decisionService.listDecisions(request));
resolver.define('getDecision', (request) => decisionService.getDecision(request));
resolver.define('listDecisionAudit', (request) => decisionService.listDecisionAudit(request));
resolver.define('updateDecision', (request) => decisionService.updateDecision(request));
resolver.define('transitionDecision', (request) => decisionService.transitionDecision(request));
resolver.define('requestDecisionDeletion', (request) =>
  decisionService.requestDecisionDeletion(request),
);
resolver.define('cancelDecisionDeletion', (request) =>
  decisionService.cancelDecisionDeletion(request),
);
resolver.define('createDecisionWorkLink', (request) => workLinkService.createWorkLink(request));
resolver.define('listDecisionWorkLinks', (request) => workLinkService.listWorkLinks(request));
resolver.define('getDecisionWorkLink', (request) => workLinkService.getWorkLink(request));
resolver.define('listDecisionRelationshipEvidence', (request) =>
  workLinkService.listRelationshipEvidence(request),
);
resolver.define('removeDecisionWorkLink', (request) => workLinkService.removeWorkLink(request));
resolver.define('generateDecisionImpactAssessment', (request) =>
  impactAssessmentService.generateImpactAssessment(request),
);
resolver.define('exportDecisionData', (request) => decisionExportService.exportDecision(request));

// Only the functioning M2.4B foundation boundaries are registered; no lifecycle placeholders.
const commitmentService = createCommitmentService({
  repository: new ForgeCommitmentRepository(),
  decisions: repository,
});
resolver.define('createDecisionCommitment', (request) =>
  commitmentService.createDecisionCommitment(request),
);
resolver.define('listDecisionCommitments', (request) =>
  commitmentService.listDecisionCommitments(request),
);
resolver.define('listMyCommitments', (request) => commitmentService.listMyCommitments(request));
resolver.define('getDecisionCommitment', (request) =>
  commitmentService.getDecisionCommitment(request),
);
resolver.define('listCommitmentAudit', (request) => commitmentService.listCommitmentAudit(request));
resolver.define('listCommitmentParticipants', (request) =>
  commitmentService.listCommitmentParticipants(request),
);

// M2.4C registers only implemented lifecycle commands; B query contracts remain unchanged.
const commitmentLifecycleService = createCommitmentLifecycleService({
  repository: new ForgeCommitmentLifecycleRepository(),
  decisions: repository,
});
resolver.define('updateDecisionCommitment', (request) =>
  commitmentLifecycleService.updateDecisionCommitment(request),
);
resolver.define('actOnDecisionCommitment', (request) =>
  commitmentLifecycleService.actOnDecisionCommitment(request),
);
resolver.define('manageCommitmentParticipation', (request) =>
  commitmentLifecycleService.manageCommitmentParticipation(request),
);

registerCommitmentObservationResolvers(
  resolver,
  createCommitmentObservationService({
    repository: new ForgeCommitmentRepository(),
    decisions: repository,
    workItemProvider: new JiraWorkItemProvider(),
  }),
);

export const handler = resolver.getDefinitions();
