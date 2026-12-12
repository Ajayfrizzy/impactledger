# R-G03A platform, financial and dependency assurance

Checked 2026-11-30 against official public sources and installed packages. No account, billing, sharing,
installation, provider or support mutation. Financial approval remains PARTIAL, not zero-charge assurance.

## Current platform findings

[Forge pricing](https://developer.atlassian.com/platform/forge/forge-platform-pricing/) (updated Nov17):
compute allowance200000GB-seconds/month, thenUSD0.000025/GB-second; KVS reads/writes0.1GB each, then
USD0.055/GB read and1.090/GB write; logs1GB, thenUSD1.005/GB. Empty KVS reads count1KB; nonempty reads use
actual size. Development, staging, production and custom development environments are metered. There is
no blanket development-environment exemption. Up to the first five associated sandboxes per production
site have an exemption effective April4,2026. The owner's site eligibility is UNKNOWN. Monthly allowances
and monitoring do not establish an enforceable zero-charge ceiling. No verified hard spending cutoff was
found; payer/period/all installations and in-flight work still require owner evidence.

[Storage transactions](https://developer.atlassian.com/platform/forge/storage-reference/entities-transactions/)
are conditional atomic operations, max25unique keys/4MB. Rate-limit accounting calls a transaction one
write operation; it is not proof of one record write or fixed billed bytes. R-G03A uses documented
[standalone key policy](https://developer.atlassian.com/platform/forge/storage-reference/entities-api/)
for actual-key claims, positive conditions for final sets, never transaction keyPolicy. Index query
filtering/empty pages still consume resources; actual index maintenance/read/conditional-check metering
needs platform confirmation. No standalone price for an index or transaction is invented here.

[Sharing](https://developer.atlassian.com/platform/forge/distribute-your-apps/) requires production deploy
before an installation link is enabled. Not-sharing restricts installation to contributors; external
judges require appropriate Sharing status and site-admin installation. Organization-only sharing is
insufficient for an external judge. Licensed/listed app restrictions must be checked for this existing
app; creating a replacement app is prohibited even where generic docs suggest it. Deployment is not
activation, sharing consent or financial approval. App ID stays unchanged.

[Graph limitations](https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/)
require organization-admin installation. [Granular scopes](https://developer.atlassian.com/platform/teamwork-graph/scopes/)
and current-user permissions both apply; intermediate types need grants, withheld scopes can silently
omit results, and changed scopes may take about a minute. API Preview/schema drift remains a hosted gate.
Manifest requests issue:jira, goal:atlassian, project:jira and team:atlassian graph scopes plus read:jira-work
and storage:app; no user-activity collection or new scope introduced. Genuine Graph success needs native
curated-query results and validated provider-specific case evidence, not Jira fallback or empty HTTP200.

## Consumption exposure — operations are not invoices

| Implemented action      | Source-backed local consumption                                                                        | What financial evidence remains missing                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Maximum monitoring      | 1318current business storage operations (R-G03B A1);historical M3.6 measured1315 retained              | Actual returned bytes, aggregate repetition, compute duration, stale/empty reads, scope failure costs       |
| Consequence export      | 138operation ceiling:134direct+4query,80query/214total rows; actual large fixture38operations          | Billed bytes for all reads, retries and selected workspace contents;512KiB response is not storage-byte cap |
| Workspace detail        | 138reads at full approved capacity, initial/final consistency included                                 | Actual per-record bytes, user fan-out, hosted latency                                                       |
| Consistency advancement | One conditionally written private revision in each covered transaction, no advance on completed replay | Conditional checks/rejections/retry metering and retained authority storage                                 |
| Dependency and closure  | Up to21transaction keys for enrolled fulfillment;20for full closure; approved DAG/history unchanged    | Snapshot/receipt/marker bytes, index maintenance and failed condition billing                               |
| R-G03A decision create  | Four standalone claims +four final record sets; one execute; <=512KiB wire                             | Extra reservations, pre-reads/recovery, successful/abandoned retention; not a flat transaction price        |
| Jira/Graph assessment   | Explicit current-user provider calls under existing service ceilings                                   | Forge function time, REST/Graph product rate limits and any independent product/API entitlement             |

No background jobs or automatic monitoring introduced. Unbounded user invocations and abandoned retained
reservations mean bounded requests do not bound monthly charges. No TTL/deletion/takeover authorized.
App controls/default deny reduce accidental use but are not a provider-enforced invoice ceiling.

## Exact owner-side evidence checklist (read-only; do not change settings)

Record date/time, app ID, Developer Space and responsible payer (no payment details); billing period,
currency, current resource usage and outstanding amounts; all deployments/versions/installations and
in-flight jobs; actual site/product plan and sandbox designation/associated production site/order among
first five; written confirmation which compute/KVS/log/transaction/Graph usage is exempt and any exclusions.
Capture existing controls showing whether charges can be prevented atUSD0, not just alerts. Record
sharing/license/listing status, judge's intended site/org/admin rights and exact granted graph scopes.
Redact tokens, personal data, payment details and unrestricted provider payloads. Revalidate immediately
before any separately approved hosted session; no payment method/paid trial/account change is authorized.

Draft support questions — NOT SENT: Does this exact app/site/install qualify for the sandbox exemption?
Does a judge installation on another site change eligibility? Is an enforceableUSD0hard stop available,
including in-flight work and all versions? How are conditional transactions/checks, index maintenance,
empty reads and abandoned reservations metered? Does Graph add a separate meter or entitlement? Can the
existing production-BLOCKED app be shared with judges and Preview scopes without paid prerequisites?
Which official evidence proves index readiness and old-writer drain? If no enforceable zero-personal-cost
path is confirmed, STOP: owner cannot be asked to add a payment method or accept incidental charges.

## Fresh dependency security and compatibility boundary

Restricted execution DNS lookup returned ENOTFOUND. Explicitly network-enabled official-registry audits
succeeded: root0findings; frontend5high findings, one chain. Logs are actual JSON, not a missing-audit
"clean" result. No registry/TLS/configuration/mirror changes. Network-enabled execution distinguishes the
restricted runner failure from a verified general owner-machine DNS outage; root cause is not otherwise
proven. Subsequent audits must retain actual command exits and raw results.

[GHSA-c8x8-7fp4-3x9w / CVE-2026-104847](https://github.com/advisories/GHSA-c8x8-7fp4-3x9w)
affects prosemirror-view<1.42.3, fixed1.42.3; attacker HTML pasted into an editor can execute script.
Installed1.41.5 path: bridge7.2.1 -> adf-schema56.7.3 -> editor-prosemirror8.0.3 and schema-generator4.0.4
-> editor-prosemirror9.0.0 -> view1.41.5. Both editor packages PIN1.41.5 exactly. The other four high
findings are propagation through bridge/ADF/editor, not five separate demonstrated exploits.

This app uses invoke/view/theme, semantic inputs and React escaped text, no ProseMirror editor or HTML
paste/render surface. Release configuration verifies no ProseMirror/EditorView implementation markers
in production output; this is reduced observed reachability, not eradication or a general dependency
safety proof. Advisory remains unresolved in the lockfile. No broad upgrade or downgrade was applied.

Official npm metadata: bridge current7.4.0 still depends on adf-schema^56.7.0; bridge7.2.2does not exist.
ADF current57.7.66is outside that major range. Editor current9.0.1still pins view1.41.5. Thus no inspected
upstream-supported compatible fix was established. npm's automatic suggestion is bridge5.8.0breaking
major downgrade; reject. A view1.42.3override would bypass exact upstream pins, introducing compatibility
risk and requiring a separately reviewed exception and editor/Bridge regression plan or an upstream fix.
That is the specific decision boundary; no override, package/lockfile change or speculative upgrade made.
Future fix must preserve invoke/context/theme behavior, build reachability and all domain/download flows.

## Owner-side Keychain recovery — no credential change performed

Actual local `pwd`/`forge lint` returned: "Keytar error detected: An unknown error occurred" and
"Something went wrong while accessing Keychain Access. Try locking and unlocking the login keychain."
This occurs before successful manifest validation; the structural18/28/52check does not replace it.

In the owner's normal interactive macOS Terminal (outside the restricted runner): open Keychain Access,
select the existing login keychain, lock then unlock it using the owner's normal secure OS prompt, and
review any legitimate Forge/node access prompt according to local policy. Do not reset/delete keychain
items, weaken access controls, display/export secrets or paste tokens here. Then run:

```sh
cd ~/Desktop/impactledger
pwd
forge lint
```

If it still fails, record `forge lint --verbose` from that same valid app root and distinguish Keytar/
network/authentication failure from actual manifest diagnostics. Redact identifiers and secrets before
sharing. If reauthentication is necessary, stop for a separate owner-led credential action; do not
change credentials automatically. CLI15.0.0reported an update warning; no upgrade was installed.
A successful owner lint log must name the exact candidate hash. Do not deploy/install as a lint fix.

## Build composition and targeted opportunities

Measured M3.8baseline main513.48kB/142.24kB gzip retained. R-G03A current build514.53kB/142.54kB gzip,
reflecting required viewer isolation; Vite500kBwarning remains visible. Local write:false production
analysis records184entry modules and a3module dynamic iframe-resizer chunk. Largest transformed module
is React DOM529555bytes; app sources include Commitments47314,App45381,Cases25348,Dependencies25012and
consequence validation18104. Those are transformed module lengths, NOT minified/network byte allocation.
See bundle-composition.json and actual build.log; no embedded cold/warm/load or CPU timings measured.

Potential focused splits: first-visited case/negotiation or dependency owners, and consequence validation
on explicit export. Simply lazy-importing every still-mounted hidden owner immediately fetches all chunks
and does not establish initial-load savings. Deferring mount until first visit must preserve drafts,
observation ownership,error/focus and current authorization; shared parser dependencies may limit gains.
No split applied without demonstrated benefit; no feature/accessibility/validation removed, dependency
added or warning threshold altered. Real iframe performance and candidate splitting are R-G04 review work.

## R-G03B accepted resource correction — 2026-12-01

M3.6historical1301direct+14queries=1315;M3.7/R-G04A1304+14=1318 is now explicitly accepted.
Runtime1664/analytical1426 unchanged;no validation removed. R-G03B maximum admitted monitoring adds
4277metadata reads+2transactions/3record sets=4279SDK requests,5597total requests/5628read rows.
These are local measurements,not invoices. See R-G03B-financial-and-judge-access-prerequisites.md and
R-G03B-transaction-and-resource-ledger.md. No real financial approval or opening artifact exists.
Owner-provided earlier successful Forge lint is recorded separately;new manifest validation still held.
