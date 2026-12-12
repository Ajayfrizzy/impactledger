# R-G04A dependency and release findings

2026-11-30. Production BLOCKED. Fresh official-registry audits are retained as raw JSON in
reports/evidence/R-G04A/root-audit.log and frontend-audit.log, with standalone command/exit/duration JSON.
Root exit0: zero findings. Frontend exit1: five HIGH findings from one transitive advisory chain.
No package or lockfile change, override, downgrade, suppression or automatic audit fix was made.

Installed-path JSON comes from npm ls --all --json: Bridge7.2.1 -> ADF56.7.3 -> editor-prosemirror8.0.3,
and schema-generator4.0.4 -> editor-prosemirror9.0.0, with prosemirror-view1.41.5. Official npm metadata
bridge-upstream.json and editor-upstream.json records Bridge7.4.0 still using ADF^56.7.0 and editor9.0.1
still pinning view1.41.5. No inspected supported compatible remediation is established. npm's breaking
Bridge downgrade and an override bypassing exact upstream pins remain rejected pending separate review.

[GHSA-c8x8-7fp4-3x9w](https://github.com/advisories/GHSA-c8x8-7fp4-3x9w), rechecked from the primary
advisory on2026-11-30, affects view<1.42.3;1.42.3 fixes attacker-HTML paste execution in the editor.
The app exposes semantic authored fields and escaped React text, not a ProseMirror editor. Release
configuration finds no ProseMirror/editor implementation markers in actual production assets. This
reduces observed reachability but does not clear the advisory or turn the frontend audit into PASS.
An upstream-supported fix and regression review, or an explicit reviewed security exception with scope
and expiry, is still required. Do not silently accept a transitive warning because the app does not
mount an editor.

Current production main515.69kB/gzip142.97kB; accepted R-G03A baseline514.53/142.54 remains recorded.
The Vite500kB warning is retained. Relative resources, unchanged app ID/scopes/schema and marker checks
pass. No feature removal, lazy-mount draft loss or warning-threshold change was used to reduce size.
The test-only browser bundle replaces the native Bridge and is NOT the production performance baseline.
Loopback navigation/resource and service durations in browser-results.json/browser-service-ledger.json
are local observations, not embedded cold/warm Forge performance, Graph latency or an invoice estimate.

Forge lint was attempted from the app root through the existing CLI15.0.0 environment. It fails before
validation with actual Keytar/Keychain output in forge-lint.log. No credential extraction/reset, CLI
upgrade or deployment was attempted. Owner recovery remains the precise procedure in
R-G03A-platform-financial-assurance.md: lock/unlock the existing login keychain in an interactive owner
session, then pwd and forge lint at this root; preserve a successful candidate-bound log. Structural
18entities/28indexes/52resolvers verification is not a substitute for Forge lint.
