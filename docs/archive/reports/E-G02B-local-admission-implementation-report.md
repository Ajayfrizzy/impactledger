# E-G02.B — Local default-deny admission implementation

Date: 2026-11-19 (Africa/Lagos).

**Disposition: local admission implementation and regression verification completed for independent
review; no deployment, publication, platform-eligibility or activation approval.** The contract
section was drafted before integrating the evaluator and is finalized here with execution evidence. Baseline commit c970e76e12f18c6cf4709e714687d2bc0b70d176,
tree 6be0829c837bccc59ffadca1e4d076efeeeff655; branch feature/eg02b-default-deny-admission.

## Admission contract

The production binding is immutable BLOCKED, with no runtime configuration/activation setter.
ACTIVE exists only in explicit local-test capabilities. Reference strings are provenance, never
production activation authority. OBSERVE is unsupported and denies. No environment variables,
remote feature flags, storage records, dependencies, scopes or new resolvers are introduced.

Pure evaluation accepts structured data only (no JSON parsing/coercion): exact plain-object fields
and strict types; unknown keys, symbols/accessors and unsupported shapes deny. Configuration:

- schemaVersion: integer exactly1.
- mode: BLOCKED or ACTIVE; all non-ACTIVE values deny. Production is pinned BLOCKED independently.
- appId: exact existing full Forge app ARI.
- environment: exact object {id,type}; id UUID-shaped, type DEVELOPMENT/STAGING/PRODUCTION only.
- buildId: nonempty 1–128-character ASCII string without spaces/control characters, matching independently supplied local build identity.
- installationScope: exact object {kind,ids}; kind EXACT, 1–32 unique UUID-shaped installation IDs.
  Wildcards/ALL/empty scope deny; no production site list is selected.
- approval: exact object {scope,reference,evidenceReference,notBefore,expiresAt}; scope LOCAL_TEST_ONLY;
  references are nonempty 1–128-character ASCII strings without spaces/control characters; dates are canonical millisecond UTC ISO timestamps;
  notBefore <= now < expiresAt, notBefore < expiresAt. Test values do not select production lifetimes.

Normalized identity contains exactly appId, environmentId, environmentType, appVersion, installationId.
Trusted production context comes from the installed @forge/api getAppContext interface; appAri.appId,
environmentAri.environmentId, environmentType, appVersion and installationAri.installationId are used.
Missing/malformed/unsupported context or API failure denies; no caller payload or test-environment
name is consulted. Existing end-user authentication and storage tenancy remain independent.

Services accept only opaque, module-branded local-test capability objects minted from explicit
configuration, identity, build identity and clock fixtures. Arbitrary objects/callbacks/serialized
copies are not authority. Their data is copied and immutable; instances share no mutable authorization
state. No permissive ACTIVE fixture lives in application/demo source. Production constructors inject
nothing and cannot enable by changing a reference string. Trusted backend construction is the test
injection boundary; code modification to misuse a test factory is not remotely obtainable authority.

Every domain denial is {ok:false,error:{code:'INTERNAL_ERROR',message:'ImpactLedger operations are
temporarily unavailable.'}} with no extra fields or application logging. Internal planner retains
its throwing interface, using the same DecisionError code/message. getText alone retains its exact
existing literal. Unknown operations deny. Admission occurs before domain validation/auth/IO; when
admitted, original validation/auth precedence, outputs and resource limits remain unchanged.

Admission is rechecked at service-to-dependency phase boundaries through per-construction facades.
An admitted invocation may finish an already submitted atomic transaction; no new mid-transaction
cancel, cleanup, OBSERVE exception or shared global shutdown state is implemented. Subsequent
requests and service-to-dependency phases reevaluate local capability scope/time. This establishes local controls only, not platform financial eligibility
or runtime activation authorization. Final verification and inventory follow below.

The full structured configuration above is for explicit **local-test** admission only. The production
binding is intentionally the short, frozen non-activatable sentinel `{schemaVersion:1,mode:'BLOCKED'}`;
there is no production ACTIVE configuration parser/setter. Invalid/incomplete/BLOCKED data all deny,
without revealing a reason. No production operator, lifetime or installation list was selected.
Text metadata is bounded non-space ASCII; appVersion is the SDK's bounded string, not a Git SHA.
The local copy routine rejects accessors/symbols/non-plain objects, sparse/extra-property arrays,
cycles/depth>8 and >32 keys/array elements. No user payload is parsed into this structure.

## Exact changed-file inventory

Baseline and current HEAD remain `c970e76e12f18c6cf4709e714687d2bc0b70d176`, tree
`6be0829c837bccc59ffadca1e4d076efeeeff655`. Preflight was clean develop with an empty index; created
`feature/eg02b-default-deny-admission` directly from it. Current index remains empty, with no commit.
No supplied persistent skill applies. No subagents were used.

Exactly **38 maintained files**: 14 application/source files, 23 test/helper/fixture files and this
report. Only seven are new (four admission modules, two test files and report); the other31 are
modified. Existing test changes supply explicit local admission, preserve all original assertions,
and narrowly normalize the private registration facade for the historical fingerprint.

1. `docs/reports/E-G02B-local-admission-implementation-report.md`
2. `src/admission/boundary.mjs`
3. `src/admission/forge-admission.mjs`
4. `src/admission/policy.mjs`
5. `src/admission/registry.mjs`
6. `src/commitments/lifecycle-service.mjs`
7. `src/commitments/observation-service.mjs`
8. `src/commitments/service.mjs`
9. `src/decisions/service.mjs`
10. `src/demo/local-demo-harness.mjs`
11. `src/export/service.mjs`
12. `src/impact-assessment/service.mjs`
13. `src/index.js`
14. `src/lifecycle/planner.mjs`
15. `src/work-links/service.mjs`
16. `tests/admission.test.mjs`
17. `tests/commitment-deletion-integrated.test.mjs`
18. `tests/commitment-deletion-inventory.test.mjs`
19. `tests/commitment-integrated-closure.test.mjs`
20. `tests/commitment-lifecycle.test.mjs`
21. `tests/commitment-observation.test.mjs`
22. `tests/compatibility-baseline.test.mjs`
23. `tests/decision-service.test.mjs`
24. `tests/export-resilience.test.mjs`
25. `tests/export-service.test.mjs`
26. `tests/fixtures/eg01b-inventory-memory.mjs`
27. `tests/helpers/commitment-harness.mjs`
28. `tests/helpers/compatibility-contract.mjs`
29. `tests/helpers/eg01c-journey.mjs`
30. `tests/helpers/local-admission.mjs`
31. `tests/helpers/resilience-harness.mjs`
32. `tests/impact-assessment-service.test.mjs`
33. `tests/internal-diagnostics.test.mjs`
34. `tests/jira-resilience.test.mjs`
35. `tests/lifecycle-planner.test.mjs`
36. `tests/product-journey.test.mjs`
37. `tests/storage-resilience.test.mjs`
38. `tests/work-link-service.test.mjs`

## Implementation and trusted identity evidence

- [policy.mjs](../../../src/admission/policy.mjs) is a dependency-free, no-IO/no-log evaluator plus exact
  SDK-shape normalization. No environment variable, flag client, KVS control record or remote API.
- [forge-admission.mjs](../../../src/admission/forge-admission.mjs) imports real `getAppContext` from the
  installed @forge/api **8.4.0**. `out/api/runtime.d.ts` and `out/api/runtime.js` expose/read
  appAri.appId, environmentAri.environmentId, environmentType, appVersion and
  installationAri.installationId. Only supported uppercase types/exact UUID-shaped IDs are accepted;
  missing/unknown/malformed/throwing context denies. Production always returns false even with valid
  context: no reference string, valid-looking artifact, payload or environment name can enable it.
- [registry.mjs](../../../src/admission/registry.mjs) explicitly classifies all27 public names and maps
  the26 domain service methods plus internal planner. getText is the only public exception.
  Unknown names/methods deny even with local capability, before SDK dispatch lookup as well as callbacks. Exact source-registry equality and the
  unchanged strict release verifier fail if a new public resolver is added without review.
- [boundary.mjs](../../../src/admission/boundary.mjs) wraps public registration, service entry and
  service-to-dependency phases with one policy. It never logs denial or probes the domain to decide
  whether a receipt/decision/user exists. Default constructors are closed; arbitrary callbacks,
  booleans, plain objects, serialized/spread copies and client-supplied selector fields are not policy.
- [local test helper](../../../tests/helpers/local-admission.mjs) alone contains positive fixture values.
  Capabilities are opaque frozen objects in a private WeakMap; configuration/identity/build data
  is copied/frozen, clock is explicitly injected, instances have no shared mutable authorization
  flag. The WeakMap is capability identity, not a per-request usage counter or persisted config.

The injection trust boundary is **backend test construction**, never a request: there is no route
from invocation payload/context into the constructor admission argument. Static tests reject
application imports of tests or application calls to the local factory. A malicious privileged
backend code writer could change any guard; this does not claim protection against rewriting the
reviewed source. No permissive default fixture or ACTIVE factory call lives in app/demo source.
The demo constructor now forwards an optional explicit capability and otherwise remains BLOCKED.

SDK errors are not used to infer local/test mode. With no injected capability, absent SDK context
returns denial. Explicit local fixtures use their own immutable virtual identity and clock; they
are not an error fallback and cannot establish actual Forge namespace/financial eligibility.

## Exhaustive service and resolver coverage

Every group below uses a protected service facade, and its repository/provider/authorizer dependency
facades retain original receiver binding (including private class fields) without mutating shared
instances. Another ACTIVE/BLOCKED construction cannot replace an existing instance's policy.

| Group                  | Methods / public resolver aliases                                                                                                                                                                             | Coverage                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Decision               | createDecision, listDecisions, getDecision, listDecisionAudit, updateDecision, transitionDecision, requestDecisionDeletion, cancelDecisionDeletion                                                            | All8 deny before domain validation/auth/IO without capability; all original behavior after admission                        |
| Commitment foundation  | createDecisionCommitment, listDecisionCommitments, listMyCommitments, getDecisionCommitment, listCommitmentAudit, listCommitmentParticipants                                                                  | All6 protected, including completed receipt paths; no OBSERVE exception                                                     |
| Commitment lifecycle   | updateDecisionCommitment, actOnDecisionCommitment, manageCommitmentParticipation                                                                                                                              | All3 protected; original parent/child/participant/ownership/receipt rules retained                                          |
| Commitment observation | getDecisionCommitmentProgress, getCommitmentJiraEvidence                                                                                                                                                      | Both protected before reads/provider work                                                                                   |
| Work links             | createWorkLink→createDecisionWorkLink; listWorkLinks→listDecisionWorkLinks; getWorkLink→getDecisionWorkLink; listRelationshipEvidence→listDecisionRelationshipEvidence; removeWorkLink→removeDecisionWorkLink | All5 protected, including legacy Jira-hydrated replay                                                                       |
| Impact                 | generateImpactAssessment→generateDecisionImpactAssessment                                                                                                                                                     | Protected before parent query or source/target hydration                                                                    |
| Export                 | exportDecision→exportDecisionData                                                                                                                                                                             | Protected before initial owner lookup; original v2/output/privacy/bounds unchanged when admitted                            |
| Internal inventory     | planDecisionDeletion                                                                                                                                                                                          | Protected throwing boundary plus dependencies; unregistered; trusted installation-admin check still mandatory when admitted |
| Public foundation      | getText                                                                                                                                                                                                       | Exact original Hello world! literal; facade requires the original pure function, not an arbitrary handler with its name     |

Production registration uses `createAdmittedResolver(new Resolver())` with no capability; production
service constructors also omit it. Actual27 registrations execute in the new tests against the real
resolver package with storage/provider/transaction spies. All26 domain names reject forged input
and repeated invocations with no domain IO or application denial logs. The registered-name set and
service mapping match exactly; a synthetic future registration fails equality and cannot delegate.

## Boundary timing, recovery and resource findings

Outer denial precedes domain request validation, trusted end-user authentication, receipt lookup,
queries, claims and Jira calls. Therefore malformed/forged/unreadable requests receive the same fixed
unavailability response, with no domain existence signal. ACTIVE preserves original auth/validation
precedence; admission does not confer decision-manager, assignee, reviewer or installation-admin power.

Per-construction dependency facades recheck before each service-to-repository/provider/authorizer
method call, including reserveReceipt, claimTargets/claimMutation and final create/mutateWithAudit.
They add no storage/Jira calls, transaction keys or writes. Checks inside an already-entered repository
or provider method are not an atomic distributed kill switch; for example an entered multi-target
claim phase can retain additional owned placeholders before the next finalization guard. The
finalization guard blocks publication after detected expiry, not cleanup of those claims.

Four new actual B01 tests advance the explicit fixture clock after receipt/commitment/participant/
audit claim. No final transaction executes, original claim bytes survive, no child/event is published
and receipt remains reserved. A prior admitted atomic transaction may still commit while a competing
BLOCKED request denies; no new audit/receipt is fabricated by denial. A lost acknowledgement with
expiry after commit returns unavailable, retains the committed result, and later explicit equivalent
admitted replay returns historical without another write/event. No original fingerprint/version/
consent is rebased by restoring admission. Existing freeze/old-cycle/reassignment races also rerun.

Instrumentation:26 actual production domain handlers, each called three times (78 denied invocations),
show zero kvs.entity/transact/asUser calls and zero application console.error denial calls. Direct
methods across all eight groups show zero dependency calls. An explicitly admitted local list
through the facade still uses exactly one query and no extra direct gets. Original mutation/query/
export/inventory budget instrumentation reruns unchanged. No record, byte, transaction or query limit
was enlarged; no resource counter, periodic task or billing/flag call was added. Local compute/JS
and getAppContext overhead, cold starts/imports and platform logging are not claimed zero-cost.

## EG02-01–26 execution mapping

**LOCAL PASS** refers only to the executed local behavior named here. NOT RUN/BLOCKED/PARTIAL
are not converted into a PASS by a related static test. A's historical scenario document is unchanged;
this report records current B execution authority and deferred scope.

| ID      | Disposition                                            | Exact evidence in tests/admission.test.mjs or unchanged regression suite                                                                                                                            | Remaining limit                                                                                                                 |
| ------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| EG02-01 | LOCAL PASS                                             | classification equals actual27 registrations, every domain method covered, new registration fails equality; unknown resolver/service names cannot delegate                                          | Future registry additions need explicit review; no new resolver                                                                 |
| EG02-02 | LOCAL PASS                                             | parameterized missing/null/string control, schema2/string schema, BLOCKED/OBSERVE/unknown mode, extra fields, symbols/prototypes; accessors and throwing clock                                      | Pure data only; no runtime configuration source                                                                                 |
| EG02-03 | LOCAL PASS                                             | production `<name>` rejects forged selectors with zero domain IO or denial logs (26 names, three calls each)                                                                                        | Actual SDK context/live requests not exercised                                                                                  |
| EG02-04 | LOCAL PASS                                             | actual production getText stays literal and facade cannot replace it with data handler                                                                                                              | Function invocation compute still not zero-dollar proof                                                                         |
| EG02-05 | LOCAL PASS                                             | parameterized app/context/environment/install/build mismatches; real SDK identity projection shape and production always BLOCKED                                                                    | Real runtime shape verified from installed signatures/source, not live app invocation                                           |
| EG02-06 | LOCAL PASS                                             | canonical inclusive start/exclusive expiry; invalid calendar/time/inverted window/empty refs; clock expiry affects subsequent admission                                                             | Fictional local approval scope, no production lifetime/operator selected                                                        |
| EG02-07 | LOCAL PASS                                             | direct `<group>.<method>` defaults BLOCKED before dependencies (27 methods including internal inventory); unknown/unbranded capability tests                                                        | Backend construction is trusted; not an end-user bypass API                                                                     |
| EG02-08 | LOCAL PASS                                             | isolated ACTIVE/BLOCKED fixtures; explicit local resolver facade preserves ACTIVE validation/results and one-query ceiling; all903 baseline regressions                                             | ACTIVE only through explicit local capabilities, not production configuration                                                   |
| EG02-09 | LOCAL PASS                                             | three repeated calls to every actual domain handler, plus concurrent ACTIVE/BLOCKED constructions                                                                                                   | Does not bound monthly invocation/compute count                                                                                 |
| EG02-10 | NOT RUN — DEFERRED                                     | OBSERVE authored reads/progress deliberately unsupported                                                                                                                                            | OD-04 deferred; OBSERVE data evaluates false, no partial admission                                                              |
| EG02-11 | NOT RUN — DEFERRED                                     | OBSERVE absent-receipt classification not implemented                                                                                                                                               | BLOCKED rejects before receipt IO instead                                                                                       |
| EG02-12 | NOT RUN — DEFERRED                                     | No completed-only OBSERVE path; ordinary ACTIVE historical replay is rerun separately                                                                                                               | No receipt exceptions under BLOCKED                                                                                             |
| EG02-13 | NOT RUN — DEFERRED                                     | No OBSERVE receipt classification; existing B/C actor/intent/ownership validation rerun in ACTIVE                                                                                                   | No reserved recovery while BLOCKED                                                                                              |
| EG02-14 | NOT RUN — DEFERRED                                     | No OBSERVE provider/export policy; all these handlers do deny under BLOCKED; original privacy/asUser tests rerun in ACTIVE                                                                          | No altered export or cached Jira result                                                                                         |
| EG02-15 | LOCAL PASS, scoped phase boundaries                    | expiry after `<entity>` claim stops before atomic finalization and preserves original claims (four actual B01 entities); real partial-claim BLOCKED preservation                                    | No cancellation within an already-entered repository phase; no cleanup/expiry takeover                                          |
| EG02-16 | LOCAL PASS, scoped atomicity                           | prior ACTIVE atomic invocation can finish while later BLOCKED calls deny without cleanup; expired admission after lost commit acknowledgement preserves completed history for explicit later replay | Already submitted atomic work cannot necessarily be cancelled; no instantaneous platform shutdown proof                         |
| EG02-17 | LOCAL PASS                                             | Original commitment lifecycle/persistence/integrated/E-G01 transaction-order, freeze/cancel/re-request/old-consent tests, plus BLOCKED ownership preservation                                       | Existing semantics unchanged; live distributed transactions unverified                                                          |
| EG02-18 | LOCAL PASS                                             | stable production denial canaries, throwing clock/accessor tests; existing storage/Jira/diagnostic fault suites                                                                                     | No private reason/config/stored values returned or denial logging                                                               |
| EG02-19 | LOCAL PASS simulation                                  | isolated ACTIVE/BLOCKED fixtures; actual handler ignores forged selector input; unchanged namespace tests                                                                                           | Actual Forge namespace remains platform evidence gate                                                                           |
| EG02-20 | LOCAL PASS                                             | Direct-method zero-call spies, actual handler kvs/transact/asUser spies, admitted one-query test; all existing resource ceilings rerun                                                              | JS/compute/log metering not proven locally                                                                                      |
| EG02-21 | LOCAL PASS for denial behavior                         | repeated actual handlers with zero domain IO/app denial logs; static absence of counters/flag/billing dependencies                                                                                  | No aggregate platform consumption cap; platform logs not measurable here                                                        |
| EG02-22 | NOT RUN — DEFERRED                                     | Static absence of native flags is tested; no SDK/propagation/configuration behavior implemented                                                                                                     | OD-05 excludes flags; no new dependency or live configuration                                                                   |
| EG02-23 | PARTIAL / PLATFORM BLOCKED                             | Local missing/expired/mismatched configuration and time boundaries execute; no runtime usage/alert/monthly-accounting mechanism exists                                                              | Near/exceeded allowances, delayed Console totals, month rollover and actual billing eligibility NOT RUN; no financial guarantee |
| EG02-24 | LOCAL PASS for preservation; external recovery NOT RUN | real B01 partial ownership remains byte-identical under BLOCKED even after historical completion; lost-ack history read-only recovery; demo default denial                                          | No actual uninstall/reinstall, erasure, installation recovery or retention policy                                               |
| EG02-25 | LOCAL PASS for regression                              | all903 historical backend and113 frontend tests rerun; manifest/release/compatibility checks; service AST and original assertion AST comparisons                                                    | All53 families/20 EG01-46 IDs retained, not full milestone closure                                                              |
| EG02-26 | LOCAL PASS denial/provenance; PLATFORM BLOCKED         | application has no local ACTIVE fixture imports/calls, runtime setter, remote flag or billing dependency; source/build scope tests                                                                  | Ledger/refs do not authorize real ACTIVE; provider proof and owner activation remain absent                                     |

The new file contributes **117 executed passing tests**; no test skip/cancel/todo is used to represent
these deferred scenario obligations. Deferred specifications are explicitly documented above, not
invented test results. Full suite is **1,020 = 903 baseline +117 new** backend tests, 15 suites.
Original53-family disposition remains48 LOCAL PASS +3 PARTIAL +1 AUDIT FAILURES +1 NOT RUN; original
M24-46 still PARTIAL for complete raw/inbound inventory. No architecture/test-matrix file was edited.

## Compatibility checks beyond counts

All eight original service algorithm ASTs match baseline after removing only admission imports,
constructor argument/facade assignments and the protected return. Formatting/trailing commas are
ignored by that AST comparison; no lifecycle/auth/transaction/query algorithm is removed.
**1,305 original assertion ASTs** across21 existing test/helper files also match after normalizing
only the explicit admission construction argument/spread. No original expected result or assertion
was weakened/deleted. Test-construction changes are imports, localAdmission arguments and forwarding
through shared/demo helpers; no automatic production fixture injection.

The historical compatibility helper now removes exactly the new private admission import and
resolver-facade construction before its byte fingerprint, preserving the old registration/request/
response/type/error declarations. The frozen JSON baseline is unchanged. New actual27-handler tests
and facade/registry assertions independently exercise that private change, rather than relying on
a relaxed hash. The strict release verifier and CI file are unchanged.

Tests execute actual registration/service/repository paths and SDK-faithful storage, not substituted
successful service results. The installed @forge/resolver CJS default export needs a test-only Node
ESM loader adjustment for direct src/index.js import; that hook changes only the Resolver import
interop for the local test. Production imports and Forge bundling are unchanged. No end-user/runtime
identity or resolver result is mocked to obtain an ACTIVE production default.

## Executed commands and actual outcomes

App root /Users/oluwaseun/Desktop/impactledger; frontend static/hello-world. Existing Node24.22.1,
npm11.19.1, @forge/api8.4.0, @forge/kvs2.1.1 package boundaries retained. No install/ci/upgrade.

| Command / directory                                                                                                             | Exit | Actual result                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------- | ---: | ---------------------------------------------------------------------------------------- |
| Git baseline/branch/status/index checks and requested local branch creation                                                     |    0 | Exact approved clean baseline, new feature branch                                        |
| `npm run format` / root                                                                                                         |    0 | Maintained source/tests formatted under root standard                                    |
| `npm run format:check` / root                                                                                                   |    0 | PASS                                                                                     |
| `npm run lint` / root                                                                                                           |    0 | PASS                                                                                     |
| `node --test tests/admission.test.mjs` / root                                                                                   |    0 | Focused run114/114 PASS before three final cases; final full suite includes117           |
| `npm test` / root                                                                                                               |    0 | **1,020 PASS**,15 suites, zero fail/skip/cancel/todo                                     |
| `npm run lint` / frontend                                                                                                       |    0 | PASS                                                                                     |
| `npm run typecheck` / frontend                                                                                                  |    0 | PASS                                                                                     |
| `npm test` / frontend                                                                                                           |    0 | **113 PASS** in3 files                                                                   |
| `npm run build` / frontend                                                                                                      |    0 | Production build,162 modules,2 relative assets verified                                  |
| `npm run verify:release-config` / root                                                                                          |    0 | 8entities/14indexes/27resolvers, app/runtime/scopes/assets and no editor marker          |
| `pwd` then `forge lint --environment staging` / app root                                                                        |    0 | No issues found; validation only, no live runtime invocation                             |
| `npm audit --json` / root                                                                                                       |    0 | 0 findings                                                                               |
| `npm audit --omit=dev --json` / root                                                                                            |    0 | 0 findings                                                                               |
| `npm audit --json` / frontend                                                                                                   |    1 | **5 high currently returned**, not a security PASS; historical17 retained below          |
| `npm audit --omit=dev --json` / frontend                                                                                        |    1 | **5 high**, unchanged production finding set                                             |
| Eight-service algorithm AST and existing assertion AST comparisons                                                              |    0 | Original behavior/assertions preserved, admission plumbing normalized only               |
| Explicit report Prettier/link, exact scope/unchanged-contract/ID/index checks, `git diff --check` and untracked-file whitespace |    0 | PASS; exact38 maintained files, index empty, no protected configuration/metadata changes |

The aggregate `npm run verify:release` was not run: it reinstalls dependencies. All requested
components were run explicitly, and no verifier was changed to bypass an audit. Final root,
release and Forge lint checks cover the final application source. The complete frontend/audit results
remain applicable to the unchanged frontend/dependency graphs; no relevant frontend/dependency change
followed those runs. Final root suite covers all cases.

Meaningful intermediate results: an editing helper initially wrapped a nested return in two factories,
causing syntax/lint failures; corrected before behavioral verification. The historical private index
fingerprint caught the intended facade change and received the narrow normalization described above.
An initial focused entry import failed due to local CJS/ESM interop, handled only in the test loader.
One static test matched ACTIVE in a comment; corrected to inspect executable activation/return patterns.
Four new expiry tests initially included setup transactions in their observation window; the fixture
now resets call instrumentation immediately before the tested operation without changing claim/state
assertions. The final PASS counts above supersede intermediate failures, not their historical record.

Raw local evidence: /tmp/eg02b-final-root-results.json, /tmp/eg02b-final-root-2.log,
/tmp/eg02b-final-frontend-results.json, /tmp/eg02b-final-frontend-2.log,
/tmp/eg02b-audit-results.json and /tmp/eg02b-{root,frontend}-{full,production}-audit.json.
These are temporary artifacts; executable tests and this complete report are the review deliverables.

## Dependency findings and changed registry evidence

On2026-11-19, the fresh npm response reports **five high frontend package findings in both full
and production graphs**: @forge/bridge, @atlaskit/adf-schema, @atlaskit/adf-schema-generator,
@atlaskit/editor-prosemirror, prosemirror-view. The underlying returned advisory remains
GHSA-c8x8-7fp4-3x9w paste XSS, prosemirror-view<1.42.3. Paths are bridge→adf-schema/generator→
editor-prosemirror→prosemirror-view. npm still suggests the unapproved major Bridge change to5.8.0.
No fix was applied. No editor bundle marker is limited exposure evidence, not remediation or waiver.

**Historical17 full-graph highs are preserved, not silently reclassified or claimed fixed.** The
prior E-G01.C/publication npm JSON and reviewed reports record those17; the current registry response
no longer returns12 tooling-package entries: @typescript-eslint/eslint-plugin, @typescript-eslint/
parser, @typescript-eslint/type-utils, @typescript-eslint/typescript-estree, @typescript-eslint/utils,
@vitejs/plugin-react, fdir, picomatch, tinyglobby, typescript-eslint, vite, vitest. The historical
underlying picomatch report was GHSA-fc5q-39xc-vjpf. This checkpoint did not establish why npm's feed
changed or verify remediation of those previously reported risks. Do not infer a fix or severity
downgrade from their absence; separately authorized dependency/security triage remains necessary.
Both package manifests/lockfiles are byte-identical to baseline; no audit suppression, overrides,
package install or breaking downgrade was introduced. Root full/production audits remain clean.
F10 remains PARTIAL, with no genuine manual accessibility evidence performed.

## Local decisions, platform limitations and final disposition

| Decision    | Current authorized B disposition                                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| OD-01       | Continue non-deployment                                                                                                                     |
| OD-03       | Implemented pure default-BLOCKED local control; production binding cannot become ACTIVE from configuration or references                    |
| OD-04       | OBSERVE deferred entirely; no partial read-only or replay exceptions                                                                        |
| OD-05       | No flags, remote config, paid dependency or observer                                                                                        |
| OD-06       | Existing atomic semantics preserved; pre-phase denial tested, already submitted work may finish; broader shutdown remains unresolved        |
| OD-07       | Explicit local provenance/scope metadata only; no production operator, site list or approval lifetime chosen                                |
| OD-09       | This report records the contract/evidence; unrelated authoritative documents unchanged, later synchronization needs separate scope approval |
| OD-02/08/10 | BLOCKED: no actual provider zero-charge eligibility/current deployment-billing inventory/release acceptance                                 |

| Evidence class             | Disposition                                                                                                                       |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Local-control verification | PASS for implemented default denial, scoped local admission and tested compatibility; deferred/partial scenarios remain as mapped |
| Platform eligibility       | BLOCKED / NOT VERIFIED: no real Console/usage/entitlement/site or distributed shutdown evidence                                   |
| Activation authorization   | NONE: no deployment/install/runtime ACTIVE or spending permission; only separately reviewed local fixtures run ACTIVE             |

No unrelated existing production defect or unsupported trusted context API was found requiring
correction. No app/repository transaction schema, budget, public error category or lifecycle policy
was redesigned. Dependency/financial uncertainty and live runtime assumptions remain explicit gates,
not reasons to add a workaround. This work does not establish an enforceable monthly zero-dollar bill:
rejected invocations/pure getText still use compute and possible platform logs. Existing deployed
versions are unaffected by local code and were not inspected. Deploying this candidate would deny
all domain operations, including authored reads/completed history; it is not authorized here.

E-G01/M24-46 PARTIAL; ADR-07 retention/erasure/raw/inbound completeness; ADR-05 portability, ADR-08
platform verification, ADR-09/E-G02 zero-spend activation, ADR-10 security/accessibility remain open.
Original53 M2.4 families and20 EG01-46 IDs are unchanged; historical60 remains59 local PASS +F10 PARTIAL.
No E-G02.C work was begun. Future authoritative architecture/security/plan/matrix synchronization
must be explicitly approved; this report does not silently rewrite A's historical proposed status.

No Git stage/commit/push/PR/merge or staging/main promotion; no Forge deploy/install/upgrade/tunnel,
live app-storage/index/runtime operation or Jira request, Developer Console/flag/environment/billing/
payment-method/permission change, paid resource, external hosted service, worker, physical erasure,
reservation cleanup/expiry/takeover, new entity/index/scope or dependency/lockfile change occurred.
Forge lint and public registry audits were the explicitly requested validation operations, not runtime
activation. Stop here for independent local implementation review; no publication is authorized.
