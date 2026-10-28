import Resolver from '@forge/resolver';
import { ForgeDecisionRepository } from './decisions/forge-repository.mjs';
import { JiraProjectAuthorizer } from './decisions/project-authorizer.mjs';
import { createDecisionService } from './decisions/service.mjs';
import { getText } from './get-text.mjs';

const resolver = new Resolver();

// Keep this resolver key stable because the Custom UI invokes it by name.
// The implementation lives in a small dependency-free module so its public
// contract can be verified locally without emulating the Forge runtime.
resolver.define('getText', getText);

const decisionService = createDecisionService({
  repository: new ForgeDecisionRepository(),
  projectAuthorizer: new JiraProjectAuthorizer(),
});

resolver.define('createDecision', (request) => decisionService.createDecision(request));
resolver.define('listDecisions', (request) => decisionService.listDecisions(request));
resolver.define('getDecision', (request) => decisionService.getDecision(request));
resolver.define('listDecisionAudit', (request) => decisionService.listDecisionAudit(request));
resolver.define('updateDecision', (request) => decisionService.updateDecision(request));
resolver.define('transitionDecision', (request) => decisionService.transitionDecision(request));

export const handler = resolver.getDefinitions();
