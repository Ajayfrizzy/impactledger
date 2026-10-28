import Resolver from '@forge/resolver';
import { StorageUnavailableRepository } from './decisions/repository.mjs';
import { createDecisionService } from './decisions/service.mjs';
import { getText } from './get-text.mjs';

const resolver = new Resolver();

// Keep this resolver key stable because the Custom UI invokes it by name.
// The implementation lives in a small dependency-free module so its public
// contract can be verified locally without emulating the Forge runtime.
resolver.define('getText', getText);

// Persistent storage is deliberately not configured until the project's
// zero-out-of-pocket billing gate is resolved. Registering the complete,
// secure resolver contract now lets the Custom UI render a clear service state
// instead of silently substituting process-local data that Forge cannot retain.
const decisionService = createDecisionService({
  repository: new StorageUnavailableRepository(),
});

resolver.define('createDecision', (request) => decisionService.createDecision(request));
resolver.define('listDecisions', (request) => decisionService.listDecisions(request));
resolver.define('getDecision', (request) => decisionService.getDecision(request));
resolver.define('updateDecision', (request) => decisionService.updateDecision(request));
resolver.define('transitionDecision', (request) => decisionService.transitionDecision(request));

export const handler = resolver.getDefinitions();
