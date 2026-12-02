# R-G03C consolidation and release plan

2026-12-01. **PROPOSED ONLY;no command below was executed.** One coherent cumulative local commit preserves approved R-G02,M3,R-G03A/R-G04A/R-G03B/B.1/C source,contracts,tests,harnesses and unique evidence. Production BLOCKED;F10 PARTIAL;M24-42 NOT RUN. All real authorization profiles/presentation remain disabled. Independent review of the exact archive and residual security decision comes first.

## Exact cumulative inventory

`docs/reports/evidence/R-G03C/consolidation-inventory.json` enumerates cumulative paths,tracked status,bytes,SHA-256 and logical source/config/test/document/evidence group. The current inventory and commit-path allowlists are excluded from their own hashes to avoid self-reference;the archive SHA inventory covers them. Review metadata patches are for reconstruction,not files to commit. Source/config/lockfiles and their shared imports form one buildable cumulative change;do not guess historical partial commits. Preserve all unique prior evidence by its original repository-relative path and bytes. Exclude previous ZIPs,nested accepted review metadata/unpacked copies,dependencies,build/dist caches,credentials,signed URLs,real profiles and unrelated artifacts. Historical reports remain historical;R-G03C supersedes financial/JUDGING/security dispositions explicitly.

## Separately authorized local consolidation commands

Run only after the owner separately authorizes this exact inventory. The NUL allowlist includes precisely the selected repository payload files,including its own inventory/allowlist metadata. `-f` is necessary only for explicitly inventoried gitignored evidence;do not add broad ignored directories. Review every staged path/hash before commit. A future changed file invalidates this inventory and requires review.

```sh
cd /Users/oluwaseun/Desktop/impactledger
git branch --show-current
git rev-parse HEAD
git status --short
git add -f --pathspec-from-file=docs/reports/evidence/R-G03C/consolidation-paths.nul --pathspec-file-nul
git diff --cached --check
git diff --cached --stat
git diff --cached --binary > /tmp/impactledger-reviewed-consolidation.diff
```

Expected branch develop,HEAD1f509e291f12a341d67b5fc0317059399a91ea3e. Compare staged paths and file hashes to the reviewed inventory before continuing. If anything differs,stop and obtain updated review;do not reset or force-stage unrelated work.

```sh
git commit -m "Consolidate reviewed ImpactLedger portability, organizational intelligence and release admission"
```

No staging/commit was performed here. Re-run repository CI as required after an authorized commit;use the existing zero-cost CI configuration and independently review results. No paid CI activation.

## Separately authorized remote promotion commands

Each remote write requires distinct owner authorization,successful required CI and independent review. The PR descriptions must state actual reviewed behavior,validation and still-closed hosted gates. Write approved PR text to a local body file,then:

```sh
git push origin develop
gh pr create --base staging --head develop --title "Promote reviewed ImpactLedger release candidate to staging" --body-file /tmp/impactledger-staging-pr.md
```

After independent review and all required checks,authorize and merge that specific PR through the repository's protected flow. Only then prepare the next reviewed promotion:

```sh
gh pr create --base main --head staging --title "Promote accepted ImpactLedger staging candidate" --body-file /tmp/impactledger-main-pr.md
```

Do not force-push,rewrite/reset staging/main,directly update either branch or merge without explicit permission. No push,PR or merge was performed. Branch promotion does not deploy Forge. Deployment,scope-upgrade approval,install/upgrade,actual grant compilation/activation and distribution are separate owner actions in the hosted runbook. Never roll back to an unfenced writer. Real all-version drain,hosted provider/performance/index/primitive/human acceptance and the independent residual HIGH security decision remain open.

## Review archive integrity

The new archive contains one repository-relative cumulative payload plus one fresh review/R-G03C metadata directory. No previous review trees/ZIPs are embedded. SHA-256 inventory,tracked baseline diff,additive untracked patch and actual isolated reconstruction validation cover all packaged repository files. Package preparation does not run application tests. Historical evidence compares byte-for-byte with the accepted B.1 repository payload. Do not treat prior failed/intermediate runs as final passing evidence.

## Final independent reconciliation

R-G03C is independently accepted for disabled repository consolidation/preparation. The refreshed inventory retains the reviewed source/lockfiles and adds only necessary reconciliation documentation and fresh audit evidence. The architecture lead's limited residual ProseMirror acceptance expires2026-12-15T23:59:00Z;enabled/judging candidates need separate review. Actual staging and the single coherent commit still require separate owner authorization.

Use [the exact staged-path/blob/binary comparison procedure](R-G03C-single-commit-verification-procedure.md) and [current owner command sheet](R-G03C-reconciliation-owner-commands.md). The [reconciliation report](../reports/R-G03C-final-review-reconciliation.md) preserves and explains the historical14finding audit. Fresh audits report root0/frontend5HIGH with no MODERATE. No application source or lockfile changes and no remote actions are authorized by this documentation update.

Final preflight update:the independently approved173literal-path historical-evidence whitespace exception is applied. Original evidence and all290reviewed candidate files are unchanged. Complete read-only whitespace checks and source/test/config negative controls pass. The final-preflight supplemental inventory and external snapshot supersede the earlier conditional snapshot. Local preflight READY;staging/commit remain separately authorized actions.
