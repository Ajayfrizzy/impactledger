import { writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { RESOLVER_CLASSES, SERVICE_OPERATIONS } from '../../src/admission/registry.mjs';
const output = 'docs/archive/reports/evidence/R-G03C/';
const denied = new Set([
  'listDecisions',
  'listMyCommitments',
  'listDependencyWorkspaces',
  'getConsequenceOverview',
]);
const mappings = Object.entries(SERVICE_OPERATIONS).flatMap(([service, methods]) =>
  Object.entries(methods).map(([method, resolver]) => ({ service, method, resolver })),
);
const rows = Object.entries(RESOLVER_CLASSES).map(([resolver, classification]) => ({
  resolver,
  classification,
  serviceEntries: mappings
    .filter((v) => v.resolver === resolver)
    .map((v) => `${v.service}.${v.method}`),
  shippedState: resolver === 'getText' ? 'PURE PUBLIC' : 'DENIED:disabled artifact',
  conditionalState:
    resolver === 'getText'
      ? 'PURE PUBLIC'
      : resolver === 'admissionOperator'
        ? 'Exact compiled operator;strict seven-action union (including admit-judging and handoff)'
        : denied.has(resolver)
          ? 'TEST denied; JUDGING exact dynamic committed rows/index/actor/continuation'
          : 'Exact TEST finite plan OR JUDGING request-local committed parent/intent scope; both require trusted authority,lease,resource reservation and domain guards',
  sdkWrites: classification.startsWith('mutation/'),
}));
const writers = [
  {
    path: 'src/changes/atomic.mjs',
    entry: 'finalizeChange',
    family: 'decision create/revise/transition/freeze/cancel/supersede',
    fence: 'scoped-storage final execute',
    evidence:
      'writer-createDecision.json;writer-updateDecision.json;writer-transitionDecision.json;writer-requestDecisionDeletion.json;writer-cancelDecisionDeletion.json',
  },
  {
    path: 'src/decisions/forge-repository.mjs',
    entry: 'executeWithConsistency',
    family: 'work-link creation/removal/reactivation',
    fence: 'scoped-storage final execute',
    evidence:
      'writer-createDecisionWorkLink.json;writer-removeDecisionWorkLink.json;writer-work-link-reactivation.json',
  },
  {
    path: 'src/decisions/forge-repository.mjs',
    entry: '#completeEquivalentWorkLinkMutation',
    family: 'equivalent work-link receipt-only completion',
    fence: 'scoped-storage final execute',
    evidence: 'writer-work-link-equivalent-receipt-only.json',
  },
  {
    path: 'src/commitments/forge-repository.mjs',
    entry: 'createWithAudit',
    family: 'commitment creation',
    fence: 'scoped-storage final execute',
    evidence: 'writer-createDecisionCommitment.json',
  },
  {
    path: 'src/commitments/lifecycle-repository.mjs',
    entry: 'mutateWithAudit',
    family: 'commitment/participation/lifecycle/independent fulfillment',
    fence: 'inherited scoped-storage final execute',
    evidence:
      'writer-updateDecisionCommitment.json;writer-actOnDecisionCommitment.json;writer-manageCommitmentParticipation.json;hosted-maximum-fulfillment-ledger.json',
  },
  {
    path: 'src/cases/repository.mjs',
    entry: 'execute',
    family: 'cases/negotiation/dependencies/combined commitment application',
    fence: 'scoped-storage final execute',
    evidence:
      'writer-createImpactCase.json;writer-actImpactCase.json;writer-linkImpactCaseCommitment.json;writer-createImpactProposal.json;writer-actImpactProposal.json;writer-applyImpactProposal.json;writer-createDependencyWorkspace.json;writer-enrollDependencyCommitment.json;writer-mutateDependencyEdge.json;writer-composed-participation.json;writer-combined-commitment-application.json;hosted-maximum-closure-ledger.json',
  },
];
const standalone = [
  ['src/decisions/ownership.mjs', 'actual decision/audit ownership claims'],
  ['src/changes/atomic.mjs', 'canonical change reservation'],
  ['src/decisions/forge-repository.mjs', 'receipt/work-association/audit reservations'],
  ['src/commitments/forge-repository.mjs', 'receipt and target reservations'],
  ['src/cases/repository.mjs', 'case/proposal/dependency receipt/target reservations'],
];
const special = [
  {
    path: 'src/admission/hosted-controller.mjs',
    entry: 'initialize',
    guard:
      'Authenticated operator only;actual-key FAIL_IF_EXISTS;validate winning control/slots;no ordinary read initialization',
  },
  {
    path: 'src/admission/hosted-controller.mjs',
    entry: 'transition',
    guard:
      'Exact private authority+release/configuration+generation/revision CAS;ack recovery only exact winner',
  },
  {
    path: 'src/admission/hosted-controller.mjs',
    entry: 'reserve',
    guard:
      'Atomic control budget CAS+exact idle-slot CAS;fixed two slots;no automatic retry/refund',
  },
  {
    path: 'src/admission/hosted-controller.mjs',
    entry: 'release',
    guard:
      'Definitive completion only;exact authority/revision/generation/invocation/token;no unconditional finally',
  },
  {
    path: 'src/admission/maintenance.mjs',
    entry: 'probe writes',
    guard:
      'Exact compiled23keys;current maintenance lease;control-fenced21/22key shapes;negative condition invariant;no provider',
  },
  {
    path: 'src/dependencies/consistency.mjs',
    entry: 'initializeConsistency',
    guard:
      'Only reviewed maintenance entry in runtime;tracked fixed operation with current lease/proof/evidence/quiescence;actual-key winner validated;no reset',
  },
];
const value = {
  scope: 'LOCAL implementation coverage;not hosted acceptance',
  inventory: {
    entities: 20,
    indexes: 28,
    resolvers: rows.length,
    product: rows.length - 2,
    conditionallyScopeable: rows.filter(
      (v) => !['getText', 'admissionOperator'].includes(v.resolver) && !denied.has(v.resolver),
    ).length,
  },
  resolvers: rows,
  services: mappings,
  internalEdges: [
    {
      from: 'actImpactCase(action=join)',
      to: 'createImpactProposal(kind=participation)',
      bindings: 'same actor/installation/decision;only nested edge',
    },
  ],
  unregistered: [
    {
      operation: 'planDecisionDeletion',
      state: 'Not a resolver;no hosted internal grant;local planner retained',
    },
  ],
  businessTransactionCallers: writers,
  standaloneClaims: standalone,
  controlMaintenanceWriters: special,
  testOnly: [
    'InMemoryDecisionRepository',
    'local demo harness',
    'createLocalTestAdmission fixtures:never read from request/configuration or imported as active Forge authorization',
  ],
};
await writeFile(output + 'admission-coverage.json', JSON.stringify(value, null, 2) + '\n');
let md =
  '# R-G03C complete resolver,service and writer coverage\n\n2026-12-01. All rows are implementation/local verification coverage. Shipped authorization is disabled.\nNo hosted acceptance or active account/install authorization exists. Native SDK record/condition sizes\nand existing domain authority tests are separate from actual platform provisioning.\n\n| Resolver | Classification | Service entry | Conditional authorization |\n| --- | --- | --- | --- |\n';
for (const row of rows)
  md += `| ${row.resolver} | ${row.classification} | ${row.serviceEntries.join(', ') || 'boundary/pure'} | ${row.conditionalState} |\n`;
md +=
  '\nAll protected rows deny under the shipped artifact before protected callbacks. Only getText stays pure\npublic. Default tests enumerate actual SDK registrations;new unknown registration fails classification.\nSDK Resolver2.0.2 overwrites accountId from backendRuntimePayload.principal before controller admission;\na direct installed-SDK integration test proves forged client context cannot select the actor.\n\n## Internal service/dependency graph\n\nEach root must enter its exact registry mapping. The only nested service edge is actImpactCase(join) ->\ncreateImpactProposal(participation),same actor/installation/decision. No representative service-group\noperation grants hosted authority. The old representative path exists only for explicitly minted local\nfixture capabilities. Every dependency phase checks service-stack ownership;SDK reads/claims/queries/\nexecute and provider arguments are separately scoped. Pure prepareCreate/prepareMutation remain\nsynchronous and grant no IO. Private class receivers are preserved;no singleton active request exists.\n\nDerived dependency observation repositories,raw consequence readers,exports,change readers and deletion\ninventory inherit/use scoped storage. Query builder proxies stay wrapped through every fluent builder.\nUnknown rows deny before cursor projection. A read cannot call a write directly or through another\nservice. Immutable resolver/identity/plan bindings and sealing/issued-phase tracking protect async\ncontinuations. Domain ownership,consent,review,freeze and asUser provider checks remain unchanged.\n\n## Six business transaction call sites\n\n| SDK caller | Family | Fence insertion | Actual local evidence |\n| --- | --- | --- | --- |\n';
for (const w of writers)
  md += `| ${w.path}: ${w.entry} | ${w.family} | ${w.fence} | ${w.evidence} |\n`;
md +=
  '\nEach caller reaches the same ONE final fence insertion site in scoped-storage.mjs. Existing conditions\nremain intact;do not append a second fence at service execute calls. Native captures verify keys,\nconditions and exact serialized bytes for each writer family,receipt-only branch,reactivation,composed\nparticipation and combined commitment application. Maximum closure21keys/fulfillment22keys preserve\nall original20/21keys. Limits25keys/512KiB include the admission condition.\n\n## Standalone and control-plane exceptions\n\n';
for (const [path, family] of standalone)
  md += `- ${path}: ${family};scoped FAIL_IF_EXISTS only,current lease/phase check,compiled exact key. May remain private after close;never public completion.\n`;
md += '\n';
for (const row of special) md += `- ${row.path}: ${row.entry};${row.guard}.\n`;
md +=
  '\nNo persistent delete/TTL/reset/force-unlock path is added. In-memory repositories are explicit local\nadapters,never the Forge SDK writer. Maintenance accepts no caller key/value/condition/code. Unknown\nleases remain occupied;no recovery/rebind command is authorized. All-viewer exports still omit private\ncontrol/lease/ownership data and protected provider evidence under their unchanged contracts.\n';
await writeFile('docs/archive/reports/R-G03C-admission-coverage-matrix.md', md);
const sdk = [];
for (const packageName of ['@forge/api', '@forge/kvs', '@forge/resolver']) {
  const path = `node_modules/${packageName}/package.json`,
    data = JSON.parse(await readFile(path, 'utf8'));
  sdk.push({ package: packageName, version: data.version });
}
const sourceFiles = [
  'node_modules/@forge/api/out/api/runtime.d.ts',
  'node_modules/@forge/api/out/api/runtime.js',
  'node_modules/@forge/resolver/out/shared/index.d.ts',
  'node_modules/@forge/resolver/out/index.js',
  'node_modules/@forge/kvs/out/transaction-api.js',
  'node_modules/@forge/kvs/out/utils/transaction-request-builder.js',
];
const interfaces = [];
for (const path of sourceFiles)
  interfaces.push({
    path,
    sha256: createHash('sha256')
      .update(await readFile(path))
      .digest('hex'),
  });
await writeFile(
  output + 'installed-sdk-interface-evidence.json',
  JSON.stringify(
    {
      sdk,
      interfaces,
      actor:
        'Installed Resolver maps backendRuntimePayload.principal.accountId onto request.context.accountId,overwriting context claims;AppContext supplies no actor',
      runtimeFields: [
        'appAri.appId',
        'environmentAri.environmentId',
        'environmentType',
        'installationAri.installationId',
        'appVersion',
        'invocationId',
      ],
      storage:
        'Standalone keyPolicy FAIL_IF_EXISTS;public Filter.operator()/filters();native TransactionBuilderImpl capture used in tests to verify exact request serialization',
      hostedInterfaceAcceptance:
        'NOT RUN;no assertion actual tenant/runtime context or transaction semantics has been hosted-verified',
    },
    null,
    2,
  ) + '\n',
);
