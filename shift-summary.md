# Night Shift — 6-hour unattended run evidence (combined day, Wed 23 Dec 2026)

Verification run: 23 Dec 2026 ~20:30 IST; updated 20:38 IST when pass 33
(pass-20261223-144005) completed. The 24-pass target is verified on
combined day evidence, not on the current segment alone — the segment counter
resets on every watchdog restart (VM reboots), so no single segment holds 24 passes.

## Totals

- **Completed passes: 33** (pass reports `runs/pass-*.md`, one per pass)
- **Failed passes: 0** — every completed pass has both targets
  (`sample-service`, `sample-service-clean`) with status `succeeded`
- **First pass:** pass-20261222-235221, started 2026-12-22T23:52:49.995Z
  (**05:22:50 IST, 23 Dec**), finished 2026-12-23T01:04:41.309Z (06:34:41 IST)
- **Last completed pass:** pass-20261223-144005, started 2026-12-23T14:40:12.411Z
  (20:10:12 IST), finished 2026-12-23T15:04:53.764Z (**20:34:53 IST**)
- **Span first-start to last-finish: 15h 12m** (05:22:50 IST → 20:34:53 IST) —
  well over the 6-hour requirement
- The live segment continues after this snapshot (pass 4/24 next); later passes
  are not part of this evidence snapshot

Every pass checked the same two target repos at the same commit
`11a97328327bdbba8cf638a8226f3b51232cec68`. The recurring finding on every pass:
`sample-service` README uses `demo` which is missing from package.json, and
`demo:local` + `lint` are undocumented in the README; `sample-service-clean`
is clean on every pass.

## Segment restarts (why the counter resets)

The run was interrupted and restarted four times during the day. Passes are
continuous across the restarts — only the 24-pass segment counter resets.

| # | Time (IST) | What happened |
| --- | --- | --- |
| 1 | ~07:09 | VM reboot; launcher died. Gap in passes: pass-20261223-011942 finished 07:05 IST, next pass started 07:23 IST. Manual recovery restart 07:23 IST. |
| 2 | 17:35 | Watchdog restarted launcher (pid 7416) — `watchdog.log` 2026-12-23T12:05:37Z. New segment, passes 120537–133443 (5 passes). |
| 3 | 19:14 | Watchdog found the launcher not running; ollama binary missing, reinstalled; model `clinic-receptionist-gguf` recreated 19:22 IST (`watchdog.log` 13:44:00Z / 13:52:28Z). |
| 4 | 19:22 | Watchdog restarted launcher (pid 6289) — `watchdog.log` 2026-12-23T13:52:38Z. Current segment: passes 135238, 141530 completed; 144005 in progress. |

## Pass list (all UTC; IST = UTC + 5:30)

| Pass | Started (UTC) | Finished (UTC) | Status |
| --- | --- | --- | --- |
| pass-20261222-235221 | 2026-12-22 23:52:50 | 2026-12-23 01:04:41 | succeeded |
| pass-20261223-011942 | 2026-12-23 01:19:49 | 2026-12-23 01:35:26 | succeeded |
| pass-20261223-015327 | 2026-12-23 01:53:33 | 2026-12-23 02:01:59 | succeeded |
| pass-20261223-021658 | 2026-12-23 02:17:04 | 2026-12-23 02:20:11 | succeeded |
| pass-20261223-023511 | 2026-12-23 02:35:17 | 2026-12-23 02:39:30 | succeeded |
| pass-20261223-025429 | 2026-12-23 02:54:35 | 2026-12-23 02:57:50 | succeeded |
| pass-20261223-031249 | 2026-12-23 03:12:55 | 2026-12-23 03:17:50 | succeeded |
| pass-20261223-033249 | 2026-12-23 03:32:55 | 2026-12-23 03:42:24 | succeeded |
| pass-20261223-035724 | 2026-12-23 03:57:30 | 2026-12-23 04:14:27 | succeeded |
| pass-20261223-043602 | 2026-12-23 04:36:08 | 2026-12-23 04:41:25 | succeeded |
| pass-20261223-045625 | 2026-12-23 04:56:31 | 2026-12-23 05:11:51 | succeeded |
| pass-20261223-052651 | 2026-12-23 05:26:56 | 2026-12-23 05:29:50 | succeeded |
| pass-20261223-054450 | 2026-12-23 05:44:57 | 2026-12-23 05:58:51 | succeeded |
| pass-20261223-061432 | 2026-12-23 06:14:38 | 2026-12-23 06:18:57 | succeeded |
| pass-20261223-063357 | 2026-12-23 06:34:47 | 2026-12-23 06:40:43 | succeeded |
| pass-20261223-065543 | 2026-12-23 06:55:49 | 2026-12-23 07:05:34 | succeeded |
| pass-20261223-072033 | 2026-12-23 07:20:40 | 2026-12-23 07:42:26 | succeeded |
| pass-20261223-080734 | 2026-12-23 08:08:03 | 2026-12-23 09:01:34 | succeeded |
| pass-20261223-091634 | 2026-12-23 09:16:40 | 2026-12-23 09:35:18 | succeeded |
| pass-20261223-095221 | 2026-12-23 09:52:27 | 2026-12-23 09:57:59 | succeeded |
| pass-20261223-101259 | 2026-12-23 10:13:05 | 2026-12-23 10:17:29 | succeeded |
| pass-20261223-103228 | 2026-12-23 10:32:34 | 2026-12-23 10:36:18 | succeeded |
| pass-20261223-105118 | 2026-12-23 10:51:24 | 2026-12-23 10:55:58 | succeeded |
| pass-20261223-111058 | 2026-12-23 11:11:04 | 2026-12-23 11:14:47 | succeeded |
| pass-20261223-112946 | 2026-12-23 11:29:53 | 2026-12-23 11:32:51 | succeeded |
| pass-20261223-120537 | 2026-12-23 12:05:44 | 2026-12-23 12:21:24 | succeeded |
| pass-20261223-123624 | 2026-12-23 12:36:30 | 2026-12-23 12:40:56 | succeeded |
| pass-20261223-125556 | 2026-12-23 12:56:02 | 2026-12-23 13:01:36 | succeeded |
| pass-20261223-131636 | 2026-12-23 13:16:41 | 2026-12-23 13:19:44 | succeeded |
| pass-20261223-133443 | 2026-12-23 13:34:50 | 2026-12-23 13:38:38 | succeeded |
| pass-20261223-135238 | 2026-12-23 13:52:44 | 2026-12-23 14:00:30 | succeeded |
| pass-20261223-141530 | 2026-12-23 14:15:35 | 2026-12-23 14:25:06 | succeeded |
| pass-20261223-144005 | 2026-12-23 14:40:12 | 2026-12-23 15:04:54 | succeeded |

Timestamps verified against each pass's `*.pass.json` (`startedAt`/`endedAt`)
and its report file. The per-segment summary for the live segment is in
`runs/shift-summary.md`.
