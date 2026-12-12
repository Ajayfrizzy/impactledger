# Single coherent R-G03C consolidation: exact verification procedure

**Prepared only. Actual staging and commit require separate owner authorization.** No command mutating Git has been executed. Approved develop HEAD is `1f509e291f12a341d67b5fc0317059399a91ea3e`.

The refreshed inventory and NUL allowlist are the same two metadata paths used by the accepted plan. This supplemental package adds `review/final-preflight/expected-staging.json` with all selected SHA-256 hashes/modes,including those two self-referential files,and the expected changed-path list/full cumulative binary-diff SHA-256. It is external to the proposed commit to prevent hash cycles. `verify-staged.py` uses read-only Git commands. The supplement's SHA256SUMS authenticates both files;compare its ZIP checksum with the reported checksum before use. Extract the supplement to `/tmp/impactledger-rg03c-final-preflight` without overwriting the repository.

The expected full binary diff is prepared without touching any index:for each selected tracked path,read `git diff --binary --full-index --no-renames --no-ext-diff --no-textconv HEAD -- <path>`;for each selected new path,read `git diff --no-index --binary --full-index --no-ext-diff --no-textconv -- /dev/null <relative-path>`. Concatenate in Git path order and hash. No temporary Git index,read-tree,hash-object -w,staging or repository initialization is used. Only the incremental diff against the accepted archive is packaged;the full cumulative diff hash avoids duplicating a30MBreview payload.

The independently approved173literal-path evidence exception is applied and the complete read-only whitespace gate passes. The final-preflight snapshot includes this approved configuration and current documentation/evidence. After separate owner permission to stage this exact verified candidate:

```sh
cd /Users/oluwaseun/Desktop/impactledger
git branch --show-current
git rev-parse HEAD
python3 /tmp/impactledger-rg03c-final-preflight/review/final-preflight/verify-staged.py /tmp/impactledger-rg03c-final-preflight/review/final-preflight/expected-staging.json --working-tree
git add -f --pathspec-from-file=docs/reports/evidence/R-G03C/consolidation-paths.nul --pathspec-file-nul
python3 /tmp/impactledger-rg03c-final-preflight/review/final-preflight/verify-staged.py /tmp/impactledger-rg03c-final-preflight/review/final-preflight/expected-staging.json --staged
git diff --cached --check
git diff --cached --stat
git diff --cached --binary --full-index --no-renames --no-ext-diff --no-textconv HEAD -- > /tmp/impactledger-reviewed-consolidation.diff
```

The verifier checks every selected working-tree and staged blob SHA-256 and mode,the exact allowlist,no duplicate/unmerged/unexpected staged entries,and byte-exact binary diff digest. Unchanged selected baseline files need not appear in the changed-path set,but must still match their staged blobs. `-f` applies only to this exact reviewed allowlist of necessary gitignored evidence;never force-add a broad directory. Stop on a mismatch,credential,unexpected source change or whitespace failure;do not discard/reset/stash cumulative work. Checksums and exclusions are not a claim that unknown secrets are impossible:review any flagged material before staging;the prepared supplement checks known credential/signed-URL patterns and the exact disabled-profile source hashes.

Only after a separately authorized local commit and successful staged verification:

```sh
git commit -m "Consolidate reviewed ImpactLedger portability, organizational intelligence and release admission"
```

Do not commit after any failed check. No push,PR,merge,remote deployment,installation,activation or real profile compilation follows automatically. The independent residual-security disposition permits disabled consolidation/preparation only and expires2026-12-15T23:59:00Z. Production BLOCKED;F10 PARTIAL;M24-42 NOT RUN. Renew enabled/judging security review separately.

## Approved final preflight

The prior173-file blocker is resolved by the independently approved exact-path .gitattributes rules. No global/wildcard exception was applied;raw evidence remains unchanged. Use the **final-preflight supplement's** refreshed expected-staging.json and verify-staged.py,not the superseded conditional snapshot from the reconciliation supplement. The exact staged-path/blob/mode/binary-diff comparison and ordinary git diff --cached --check remain mandatory after separate staging authorization. No staging or commit was performed during readiness preparation.
