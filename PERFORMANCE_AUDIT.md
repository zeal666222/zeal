# Zeal performance audit

The local audit fixed a Zustand cross-tab update loop, retained the shared Tailwind design tokens, and added development-only API phase timings through `Server-Timing`. Overlapping public first-page feed requests share a pending read by page size. Viewer authentication and cheer reads remain per request. Deep pagination keeps the timestamp and ID cursor and adds a timestamp bound to help PostgreSQL seek into the existing index.

## Measured results

| Scenario | Before | After |
| --- | ---: | ---: |
| Five overlapping warm public feed requests, median of five bursts | 826 ms and five upstream reads | 579 ms and one upstream read |
| Deep feed cursor SQL, median of five runs on a disposable PostgreSQL fixture | 59.18 ms and 59,486 rows discarded | 0.37 ms and one row discarded |
| Cold login, median of five fresh Turbopack runs per compiler | 51.51 s with Babel | 34.92 s with the opt-in native compiler |
| HMR, median of five browser edits per compiler | 1.39 s with Babel | 1.55 s with the opt-in native compiler |

The two cursor queries returned the same ordered page in the fixture. The SQL figures measure execution on synthetic data. The feed burst figures measure request completion and include upstream transit.

Use `npm run dev:rust-compiler -w web` to try the experimental compiler on the installed Next.js version. To compare cold starts, alternate compiler order and set `ZEAL_NEXT_DEV_DIST_DIR` to a fresh output directory for each run. The compiler stays opt-in because timings varied, including during HMR.

The unread-summary investigation found that forcing indexed conversation lookups improved a 1,000-membership fixture from 52.0 ms to 36.0 ms and slowed a 10,000-membership fixture from 251.1 ms to 309.1 ms. The fixture evidence did not justify changing the query or schema.

## Verification scope

Local coverage includes cross-tab sync, feed pagination and visibility, overlapping feed requests from separate accounts, profile isolation, and chat authorization. TypeScript, production build, CSS compilation, and targeted regression checks passed during the audit. Staging API timings, deployed PostgreSQL plans, OAuth, and payment sandbox flows require approved staging infrastructure. The local audit score was 84/100.
