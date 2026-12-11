# Staging dependency disposition — review required

As of 4 December 2026, fresh npm production audits report zero root findings and five HIGH frontend findings, all in the `@forge/bridge` → Atlaskit schema/editor → `prosemirror-view` chain. The underlying [paste-handling XSS advisory](https://github.com/advisories/GHSA-c8x8-7fp4-3x9w) affects versions before 1.42.3. The installed chain includes pinned 1.41.x editor views. npm proposes a major-version bridge downgrade to 5.8.0, which is not an established compatible fix.

Current registry metadata shows bridge 7.4.0 still uses the 56.x schema family; current editor-prosemirror 9.0.2 pins prosemirror-view 1.41.7. This does not establish a supported patched combination. No forced override, downgrade or broad upgrade was made. Recheck upstream before an enabled staging candidate and validate any proposed correction against Forge and product behavior.

The ordinary production build completed; its JavaScript has no literal ProseMirror, prosemirror-view or clipboardParser markers. Product source contains no direct ProseMirror import, contentEditable, paste handler, DOMParser or dangerouslySetInnerHTML use. These observations do not prove dependency code absent or prove exploitability impossible; React's compiled bundle contains a dangerouslySetInnerHTML string. Four account-related values found in the private fixture observation were checked against the compiled assets and none appeared. Build produced a chunk-size warning.

The development-only exception expired at TEST closure. No staging exception is granted. Before staging activation, an independent reviewer must assess current package and bundle evidence, actual reachable rendering/paste paths and a time-limited, bounded staging-specific exception or a supported fix; define scope, expiry and revocation conditions. Production remains blocked.

## Proposed staging-specific review conditions — 4 December 2026

Fresh production audits again returned root zero and frontend five HIGH; bridge 7.4.0 still selects Atlaskit schema `^56.7.0`, while current editor-prosemirror 9.0.2 pins prosemirror-view 1.41.7. The current lockfile contains bridge 7.2.1, adf-schema 56.7.3, editor-prosemirror 8.0.3 and 9.0.0, and prosemirror-view 1.41.5 in the affected chain. No compatible supported fix was established, and the npm-suggested bridge 5.8.0 downgrade was not applied.

A possible exception is **proposed for independent review only**, for one identified staging artifact hash, the existing private testing installation, named authorized test actors, and the finite acceptance window. It should expire at the earlier of 24 hours after authorized admission or final staging closure. Revoke immediately on emergency closure, a reachable vulnerable paste/render path, untrusted HTML execution, a new relevant advisory, altered bundle/dependencies or authorization, scope expansion, unexpected exposure, or evidence the reviewed controls no longer hold. Require re-review before continuation. This is not an approval and does not revive the expired development exception.

The existing ordinary bundle marker and source review are limited negative evidence; React contains generic dangerous-HTML support and absence of literal editor markers is not proof of unreachability. Preserve React text escaping and current input validation; do not introduce HTML insertion, rich-text paste handling, extra privileges or unreviewed frontend dependencies as compensating measures. A real enabled artifact's exact dependency inventory, build hash, output and untrusted-content paths still require review before any staging exception can be considered.

## Production 2.0.0 source review, 11 December 2026

The locked dependencies now report five moderate findings in each package boundary through Forge manifest, Cheerio and `css-what`. The application has no direct selector-parser calls, and the sealed browser module inventory contains no `css-what` module. Backend transitive reachability was not verified. The advisories identify 8.1.0 as the patched parser version. A compatible dependency resolution still needs review.

The frontend also reports five high findings through Forge Bridge and Atlaskit for the ProseMirror paste advisory described above. The sealed production browser inventory excludes the affected editor implementation. Both published lockfiles match the sealed release.
