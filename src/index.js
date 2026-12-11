import { createConsequenceExportService } from './consequence-export/service.mjs';
import { ForgeConsequenceRepository } from './consequences/repository.mjs';
import { createConsequenceService } from './consequences/service.mjs';
import { createMonitoringService } from './monitoring/service.mjs';
import { ForgeDependencyRepository } from './dependencies/repository.mjs';
import { createDependencyService } from './dependencies/service.mjs';
import { createNegotiationService } from './negotiation/service.mjs';
import { ForgeCaseRepository } from './cases/repository.mjs';
import { createCaseService } from './cases/service.mjs';
import { TeamworkGraphProvider } from './teamwork-graph/provider.mjs';
import { createGraphContextService } from './teamwork-graph/service.mjs';
import { createChangeService, ForgeChangeRepository } from './changes/service.mjs';
import { createFollowThroughExportService } from './follow-through-export/service.mjs';
import { ForgeFollowThroughRepository } from './follow-through-export/repository.mjs';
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
// Authenticated operator dispatch is handled by the same fail-closed registration boundary.
resolver.define('admissionOperator', () => {
  throw new Error('Operator boundary required');
});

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

const followThrough = createFollowThroughExportService({
  repository: new ForgeFollowThroughRepository(),
  decisions: repository,
});
resolver.define('exportDecisionFollowThrough', (request) =>
  followThrough.exportDecisionFollowThrough(request),
);

const changes = createChangeService({
  repository: new ForgeChangeRepository(),
  decisions: repository,
});
resolver.define('listDecisionChanges', (request) => changes.listDecisionChanges(request));
resolver.define('compareDecisionChange', (request) => changes.compareDecisionChange(request));

const graphContext = createGraphContextService({
  repository,
  provider: new TeamworkGraphProvider(),
  caseRepository: new ForgeCaseRepository(),
  commitmentsRepository: new ForgeCommitmentRepository(),
  changesRepository: new ForgeChangeRepository(),
});
resolver.define('getDecisionGraphContext', (request) =>
  graphContext.getDecisionGraphContext(request),
);

const negotiationService = createNegotiationService({
  repository: new ForgeCaseRepository(),
  decisions: repository,
  lifecycleRepository: new ForgeCommitmentLifecycleRepository(),
});
resolver.define('createImpactProposal', (request) =>
  negotiationService.createImpactProposal(request),
);
resolver.define('getImpactProposal', (request) => negotiationService.getImpactProposal(request));
resolver.define('listImpactProposals', (request) =>
  negotiationService.listImpactProposals(request),
);
resolver.define('actImpactProposal', (request) => negotiationService.actImpactProposal(request));
resolver.define('applyImpactProposal', (request) =>
  negotiationService.applyImpactProposal(request),
);
const caseService = createCaseService({
  negotiation: negotiationService,
  repository: new ForgeCaseRepository(),
  decisions: repository,
  changes: new ForgeChangeRepository(),
  provider: new TeamworkGraphProvider(),
});
resolver.define('createImpactCase', (request) => caseService.createImpactCase(request));
resolver.define('listImpactCases', (request) => caseService.listImpactCases(request));
resolver.define('getImpactCase', (request) => caseService.getImpactCase(request));
resolver.define('actImpactCase', (request) => caseService.actImpactCase(request));
resolver.define('linkImpactCaseCommitment', (request) =>
  caseService.linkImpactCaseCommitment(request),
);
resolver.define('listImpactCaseAudit', (request) => caseService.listImpactCaseAudit(request));

const dependencyService = createDependencyService({
  repository: new ForgeDependencyRepository(),
  decisions: repository,
});
resolver.define('createDependencyWorkspace', (request) =>
  dependencyService.createDependencyWorkspace(request),
);
resolver.define('listDependencyWorkspaces', (request) =>
  dependencyService.listDependencyWorkspaces(request),
);
resolver.define('getDependencyWorkspace', (request) =>
  dependencyService.getDependencyWorkspace(request),
);
resolver.define('enrollDependencyCommitment', (request) =>
  dependencyService.enrollDependencyCommitment(request),
);
resolver.define('mutateDependencyEdge', (request) =>
  dependencyService.mutateDependencyEdge(request),
);
resolver.define('listDependencyHistory', (request) =>
  dependencyService.listDependencyHistory(request),
);

const monitoring = createMonitoringService({
  decisions: repository,
  changes: new ForgeChangeRepository(),
  repository: new ForgeCaseRepository(),
  commitments: new ForgeCommitmentRepository(),
});
resolver.define('getDecisionMonitoring', (request) => monitoring.getDecisionMonitoring(request));

const consequences = createConsequenceService({ repository: new ForgeConsequenceRepository() });
resolver.define('getConsequenceOverview', (request) =>
  consequences.getConsequenceOverview(request),
);
resolver.define('listConsequenceTimeline', (request) =>
  consequences.listConsequenceTimeline(request),
);

const consequenceExport = createConsequenceExportService({
  repository: new ForgeConsequenceRepository(),
});
resolver.define('exportDecisionConsequences', (request) =>
  consequenceExport.exportDecisionConsequences(request),
);

export const handler = resolver.getDefinitions();

// Trusted installation lifecycle entry point; not a Custom UI resolver.
export { installedHosted as installed } from './admission/forge-admission.mjs';
