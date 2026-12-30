# CI Maintenance and failure troubleshooting

## Check division of labor

- `v8-policy` in Linux(Node 24.22.3) performs a full public history scan, version,audit,lint and release script testing.
- Windows of Node 24.22.3(with DSH `0.4.0-alpha.2` The desktop's built-in runtime version) executes four non-overlapping test shards, covering all package tests. each worker File isolation is maintained, with up to two test processes per unit; build, type, and real package checking are executed in parallel as independent tasks.
- `v8-required` must wait at the same time policy, all Windows 24.22.3 Sharding and Linux build/The full test was successful. Removed standalone macOS Observation tasks.
- tag release verifies that the same commit is already in `v8` Pass `v8-required` Then directly perform verification, packaging, four-package clean installation and create draft, without re-running repeated four-slice tests.`ci-workflows.test.mjs` use real Vitest File discovery checks integrity with the fragmenter.
- It only prompts if the upload of diagnostic attachment fails and does not overturn the completed check. Generating a license only uses newline changes to reuse the publisher's original corrections, but the content difference still fails;APIErrors, test timeouts, public content, bugs, build and installation failures continue to block.

## Dependency Announcement Patch (2026-10-06)

Pages before release audit hit `source-map-js` high-risk announcement [GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q). This dependency comes from Vitest → Vite → PostCSS. The work area is `<1.2.2` increase precision `1.2.2` Overwrite and update the lock file to avoid continuing to parse to the vulnerable version; not degraded audit threshold, and the product package version has not been changed. Re-execute frozen installation, build and test after patching.

## Historical failure review (2026-10-04)

The scope of the review is based on what was available at the time 56 times v8 CI,14 times Release,7 times npm Workflow and check for failure early in rerun success attempt.

| Category | Evidence and processing |
| --- | --- |
| Compensation test exceeds 15 seconds | [0.0.1 publish](https://github.com/netesy/writer/actions/runs/37133126010) twice attempt, and [preview.7](https://github.com/netesy/writer/actions/runs/36428968244) All hit `retcon-retry-receipt.spec.ts`. Now reuse the real book creation preparation once, and each use case is completely copied into an independent book warehouse and Git History; assertions, number of cases, and timeouts remain at their original values. |
| Windows Test process exits unexpectedly | [0.0.1 First release test](https://github.com/netesy/writer/actions/runs/37191335305) Three times with history attempt appear `Worker exited unexpectedly`. The log is not enough to prove the specific cause of the native crash; a successful rerun is not regarded as a cure. Added parent process checkpoint and Node fatal report, continue to retain failure semantics. |
| npm Upload received but version not yet visible | [0.0.1 npm publish](https://github.com/netesy/writer/actions/runs/37192544632) With multiple historical releases exceeding the original short polling window. Submission and verification are now staged; not ready yet. draft, use it after it becomes visible `phase=verify`, do not retransmit the original. |
| Old paths, permissions, package names or wrong contracts | Early included Windows Short paths, isolated installation permissions, unpublished dependency names, old host incorrect formats, and license line endings. Corresponding repairs have entered the baseline; related checks continue to be retained, and these real errors cannot be classified as timeouts. |

## diagnostic materials

Windows CI and release test save `.tmp/ci/` for belt Node versions, shards and attempt identified artifact, reserved 14 Day:

- `results.json`: Specific use cases, failures and time-consuming.
- `progress.json`: The parent process records completed, running and unstarted files;worker The last file can still be located in the event of an unexpected exit.
- `workers.jsonl`: In fixed version Vitest fork The actual exit code, signal and whether the stop is controlled are externally recorded; the startup, termination, isolation or failure rules are not changed. The progress also records the last active use case and marks unhandled errors as failures. You cannot just look at Vitest JSON in `success` field.

When a process ends unexpectedly,IPC of `disconnect` may precede `exit` arrived,Vitest will then be called `stop()` Clean up. Diagnosticator found before stopping request IPC Exception marks are retained during disconnection to avoid mistakenly recording subsequent cleanup as a planned stop; normal stops are still recorded as planned stops. The real process fixture verifies both abnormal termination with non-zero failure and ordinary exit, neither of which can be omitted.
- `loader.json`: Stages and inspection results of the real host fixture.
- Node fatal report: only in Node Capable of catching fatal errors when generated, enabled `--report-exclude-env`, do not record environment variables. No reports do not prove that there are no native crashes.

When it fails, first look at the specific assertion and the last active file, and then determine whether the test process is abnormal or the external service is waiting. Don't increase timeouts globally, skip failing assertions, or automatically retry the entire test suite. Keep the original when you need to rerun attempt material.

The first round of this optimization Node 22 Verify caught in new fixture `fs.cpSync` of Windows Native access violation (`0xC0000005`). Replication has been changed to use directory traversal with standalone `copyFileSync`, does not follow the link; complete 30 The compensation test is in Node 22 Passed. This positioning is only for this recurrence and does not include all historical worker The withdrawals were all attributed to the same reason.Vitest The upgrade must run real worker Terminate the fixture, confirming that exit evidence and non-zero failure status are still valid.

## Speeding up evidence and boundaries

Same machine, same public tree (643 files,48 Full history scan of commits), batch read Git object after approx. 92.6 seconds down to 4.8 seconds; still check all paths, patterns, and verify each unique blob. Approx. per batch 8 MiB, a single object retains its original 16 MiB upper limit, binary press Git The declared number of bytes parsed.

Compensation test 30 A use case, in the final implementation of file-by-file copying and exit diagnosis, the same machine Node 24 Approximately from 112 seconds down to 85.5 seconds, the slowest single entry is approximately from 7.1 seconds down to 5.5 seconds;Node 22 Full run approx. 66 seconds. Measurements include native load and are not guaranteed every time CI All have the same proportion; the final time consumption is recorded in workflow and artifact Comparison shall prevail.

PR, merge and tag The event-level checks for are still retained; reuse of success results across commits has not yet been introduced. Reducing duplication of release testing and single scans does not mean omitting actual installation, package integrity or cross-version checks.
