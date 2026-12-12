# R-G03C monitoring continuation contract and measurements

2026-12-01. Complements the pre-implementation judging contract. No hosted timing/provider/billing acceptance is claimed.

The original approved maximum still comprises three cases,each with three linked-child workspaces:nine32-node64-edge workspaces and their actual parent decisions. Original business path remains1,304direct reads+14queries=1,318operations,within1,664runtime/1,426analytical bounds. No case,workspace,node,edge,prerequisite or evidence capacity was reduced. JUDGING reuses this exact algorithm through explicit user-driven bounded phases;legacy finite TEST behavior remains compatible.

Each phase adds at most192fresh unique record keys. A strict signed server journal in the existing private admission-lease entity stores only entity/key/content-hash references,query digests and authority-bound selected-input hash,time and progress. It stores no raw records/provider payloads. Ceilings:1,536keys,32pages,235,000journal bytes,15minutes. Journal IDs are random256-bit keys distinct from two invocation slots;cursor contains only key,positive revision and HMAC. Binding covers actor,installation,release,configuration,generation,selected decision/version and consistency authority. Query/association/case/commitment changes are detected by fresh hashes/query reruns. No browser-submitted previous result is accepted.

Every request acquires a new lease and atomic resource allocation. Previously journaled values are freshly batch-read16at a time with current control/lease/consistency checks;only those request-memory values can replay. Final completion refreshes all journal keys,reruns query closures and checks actual consistency and selected-decision fence last. Existing dependency/service/final permission boundaries remain. This is a bounded fresh observation,not a database-wide transactional snapshot. Health/results are withheld on partial progress. Partial envelopes contain only incomplete coverage,count/page/cursor;manual Continue or Restart only,no polling/background/asApp.

A positive checkpoint CAS includes exact journal revision,admission generation and lease. New FAIL_IF_EXISTS journal claims recover only from exact positive acknowledgment;unknown outcomes occupy the lease. Retry before durable progress succeeds;stale committed cursor revision requires restart. Close/expiry/generation change,source drift,permission loss,cross-actor/root use,tampering and invalid revision fail closed. Frontend invalidation discards prior results and incomplete observations never show complete health. Expired journals are not silently deleted;retention/write allocations cover abandoned/restarted observations and capacity exhaustion stops new work.

## Actual local request-boundary measurements

| Phase | Unique keys | One SDK requests | One rounded read units | One response bytes | Two overlapping SDK requests | Two rounded read units |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 192 | 233 | 236 | 852900 | 473 | 478 |
| 2 | 384 | 267 | 292 | 1189972 | 541 | 590 |
| 3 | 576 | 311 | 362 | 1566855 | 629 | 730 |
| 4 | 768 | 344 | 417 | 1872810 | 695 | 840 |
| 5 | 960 | 386 | 482 | 2246127 | 779 | 970 |
| 6 | 1152 | 455 | 575 | 2686716 | 917 | 1156 |
| 7 | 1249 | 585 | 862 | 4596211 | 1177 | 1730 |

Single total:2,581SDK requests,3,226estimated rounded read units,15,011,591response bytes. Two-overlap total:5,211SDK requests,6,494read units,30,021,479response bytes,max2inflight. These totals span seven separately admitted phases,not one minute or invocation. Extra overlap acquisition CAS/recovery traffic is counted. Per-pair1,177requests is an aggregate of two chains,not a1,177-dependent-call path. The final single phase is585SDK/862read units/4,596,211response bytes,within1,024SDK/1,536read units/5MB reservations. Worst pair is1,730observed read units;reserved pair3,072within3,500application rate window. Explicit simulated user time advances120seconds between pairs;this is not automatic runtime waiting or a real measured traffic rate.

Before phases,maintenance reserves its own resources;the resource pool is never refunded. Two full observations reserve70MB reads in the80MBapp envelope,leaving a finite allowance for controls/maintenance/other work. Real grant plans must allocate from actual remaining free app allowance and may permit fewer maximum observations. Platform billing is not equivalent to protocol bytes or rounded rate units.

Maximum native SDK transaction serialization under JUDGING:verified closure21items/48,390bytes;four-prerequisite independent fulfillment22items/19,016bytes. These include exactly one final positive admission fence and preserve all ownership,consent,review,version and consistency conditions. Both stay below25items/512KiB. Native wire captures and all24writer-family ledgers are included.

Twenty seconds /585requests gives a theoretical34.19ms mean before application,pacing/provider work,not a latency guarantee. Real cold/warm,p95/p99,overlap,SDK semantics,index readiness,denial/maintenance traffic and billing remain NOT RUN hosted gates. Local tests cover interruption/retry,actor/root/tamper/expiry/generation/source/permission invalidation,twoleases and resource/rate exhaustion;manual browser journeys are synthetic only.
