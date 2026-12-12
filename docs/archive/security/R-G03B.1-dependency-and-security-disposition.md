# R-G03B.1 dependency and security disposition

2026-12-01. NO dependency, lockfile, override or scope change. Production BLOCKED. No risk exception
is granted by this report. The accepted R-G03B raw audits remain unchanged historical evidence.

## Fresh results and provenance

Sandbox registry reads failed DNS (ENOTFOUND); those raw logs remain separate. Actual read-only npm
registry access outside that network restriction subsequently succeeded. `root-audit-official.log` and
`frontend-audit-official.log` are fresh authoritative results with actual exit1/duration receipts:
root **2 findings:1CRITICAL,1MODERATE**; frontend **8:1CRITICAL,5HIGH,2MODERATE**. The earlier root zero
and frontend five-HIGH results are not overwritten or passed off as fresh. All findings remain gated.

## Five HIGH / ProseMirror

Primary [maintainer advisory](https://github.com/ProseMirror/prosemirror-view/security/advisories/GHSA-c8x8-7fp4-3x9w):
view<1.42.3 accepts unsafe attacker HTML during editor paste;1.42.3 adds validation. No known workaround
is claimed by upstream. Installed Bridge7.2.1 -> ADF56.7.3 -> editor-prosemirror8.0.3 and
ADF schema-generator4.0.4 -> editor-prosemirror9.0.0 converge on view1.41.5. Exact npm ls paths and
lockfile package entries are retained. Five findings represent the affected package and transitive chain,
not five separate proven exploits in ImpactLedger.

Fresh official npm metadata: latest Bridge7.4.0 still depends on ADF^56.7.0; the inspected compatible
ADF line ends56.7.3 with editor^8.0.0 and generator^4.0.0. Latest ADF57.7.68 is outside that Bridge range
and uses editor^9.0.0. Latest editor9.0.1 still pins view1.41.5. npm now advertises Bridge7.4.0 as a
non-major fixAvailable; that metadata hint does not establish a compatible, vulnerability-free resolved
tree. The actual compatible dependency declarations still lead to the affected view pin. No supported
compatible remediation is demonstrated by these inspected upstream versions. No Bridge downgrade,
forced install, exact-pin override or repetition of the rejected mixed ProseMirror override experiment.

Actual product source exposes authored text through escaped React rendering and semantic controls;
no ProseMirror editor or HTML paste surface is mounted by ImpactLedger. Fresh production build marker
verification is retained separately. This is limited negative reachability evidence, not proof that the
advisory is resolved. Bridge runtime/host pathways and upstream changes remain a trust boundary. The
new finite verification client invokes Bridge and shows only redacted receipts; it adds no rich editor.

Residual-risk disposition proposed for SEPARATE security review: retain HIGH/open, identify owner,
fixed candidate hash, installed paths, affected clipboard prerequisite and verified asset graph; obtain
upstream-supported coordinated remediation, then lockfile/regression/build/real hosted verification.
If an exception is requested later, require explicit reviewer/owner approval, scope, expiry through the
whole judging period, host/Bridge reachability assessment, monitoring and revocation triggers. This
checkpoint grants no exception and cannot declare deployable/judge-ready solely from marker absence.

## Newly reported CRITICAL / cross-spawn

[GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) covers Windows cmd.exe batch-file
argument injection in7.0.x; patched7.1.0 (and6.0.7 for the6line). Installed7.0.6 comes from ESLint10.13.0
in BOTH package boundaries, development-tool scope. The maintainer identifies Windows with attacker
controlled command arguments as the prerequisite; this local macOS environment is not that execution
path. Forge's application source does not launch child processes, and the frontend cannot run Node
cross-spawn. Do not generalize local macOS evidence to Windows contributor/CI safety. Preserve CRITICAL
in the audit; a separately reviewed compatible dev-tool lockfile update and checks are required.

## Newly reported MODERATE / glob and propagated manifest finding

[GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c) covers excessive ignore-pattern
brace/glob expansion in13.0.5..14.0.5; patched14.0.6. Both boundaries override glob14.0.3. Root path is
@forge/api8.4.0 -> @forge/manifest13.8.0 -> glob; frontend path is Bridge7.2.1 -> manifest13.8.0 -> glob.
Frontend also reports manifest as MODERATE via this path. User-controlled glob ignore patterns are not
accepted by maintained product resolvers. Glob/manifest usage is SDK/build tooling; server dependency
presence is real and must not be described as dev-only simply because the app does not call glob.
Search results and production module/asset evidence distinguish installed dependency from reachable
business execution, without asserting all upstream SDK internal paths are impossible. Review replacing
the pinned override with a supported fixed version and rerun checks in a separately authorized update;
no override or lockfile update was made here.

## Security boundaries retained

20entities/28indexes/53resolvers, app ID/runtime/provider scopes unchanged. Disabled backend and
verification presentation; no real profile, operator, financial approval or test-opening artifact.
Maintenance completion now binds original generation AND exact lease; fresh read batches reject partial,
foreign, missing or duplicated metadata. Batching is not an atomic snapshot and does not change domain
owner/consent/freeze/independent review checks. All final writer fences remain. No protected Graph payload,
summary/name snapshot or credentials enter the review package. No live Jira/Graph request occurred.

Actual current-candidate owner-environment Forge CLI15 validation now reports0errors/0warnings and
1MAJOR_VERSION_RULE scope-upgrade approval,exit1. Default sandbox Keychain failure is separately retained.
The approval is not deployment/upgrade authorization. Verbose signed upload URL was redacted with hash
provenance. Hosted schema/read consistency semantics,latency/rate,zero-personal-cost assurance and real
multi-user/privacy/accessibility/Graph acceptance remain absent.
No deployment, install, production activation, sharing change or financial action is authorized.
