# R-G03C targeted remediation compatibility (before mutation)

2026-12-01. Official advisory and npm metadata were rechecked before changing either boundary.
ESLint10.13.0 declares cross-spawn^7.0.6. Fixed7.1.0 satisfies that range and Node24;normal transitive
resolution is selected (npm resolved patched7.1.2 within the same range),without a new cross-spawn override or direct production dependency.

Existing glob override14.0.3 is replaced with14.0.6:the patched release stays on the already-reviewed14
line and supports Node18/20/>=22. Existing Forge manifest13.8.0 declares glob^13.0.0;the project already
uses a reviewed14line override. This correction does not introduce another major override. Maintain
actual API/Bridge/manifest versions and verify manifest tooling/build/tests. glob14.0.6 requires
minimatch^11.0.5,so the existing11.0.3 override must move to11.0.5 as its smallest required compatible
patch. Its declared @isaacs/nonrecursive-glob-match^1.1.0 requires the companion1.0.3->1.1.0 update. Keeping11.0.3 would violate the fixed glob declaration. No other blanket update is authorized.

Latest inspected Bridge7.4.0 still uses ADF^56.7.0;latest editor-prosemirror9.0.1 pins vulnerable
view1.41.5. Recheck compatible ADF/editor declarations and retain fiveHIGH if no supported fix exists.
No mixed ProseMirror override,Bridge downgrade/forced upgrade or self-approved exception.

Primary advisories:
[cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m),
[glob](https://github.com/advisories/GHSA-qxr8-q827-836c),
[ProseMirror](https://github.com/ProseMirror/prosemirror-view/security/advisories/GHSA-c8x8-7fp4-3x9w).
Raw official metadata,installed constraints and before/after audits accompany the report.

## Additional advisory discovered during mandatory audit

GHSA-cf2h-pxjq-68xw now affects minimatch 11.0.0–11.0.6; the official advisory identifies 11.0.7 as patched. Replace the existing 11.x override with exactly 11.0.7 (the smallest fixed release). This satisfies glob 14.0.6's ^11.0.5 requirement and preserves the existing override strategy. Re-run both official-registry audits and integrated checks; retain the earlier audit failures. Source: https://github.com/advisories/GHSA-cf2h-pxjq-68xw .

The subsequent official frontend audit also returned GHSA-c859-jr93-m5j4 and GHSA-hqmv-qgp3-jx75, affecting 11.0.7. Both current advisory version tables identify 11.0.8 as patched (older narrative text in the cache advisory still says no patch). Use exactly 11.0.8, retaining the same compatible ^11.0.5 dependency constraint and Node24 support. This amendment precedes the final resolution. Sources: https://github.com/advisories/GHSA-c859-jr93-m5j4 and https://github.com/advisories/GHSA-hqmv-qgp3-jx75 . Earlier audits remain preserved as actual failures.
