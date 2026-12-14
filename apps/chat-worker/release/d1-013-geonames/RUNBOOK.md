# D1 013 — GeoNames worldwide birthplaces

Adds an offline worldwide gazetteer to `zeal-chat-db`. Birthplaces typed in chat
(e.g. "Meerut, UP", "Bulandshahr, Uttar Pradesh, India", "Springfield IL") then resolve inside
Zeal's own D1, with the IANA timezone from GeoNames. No third-party request is made at lookup time.

**Data licence:** GeoNames, CC BY 4.0. Attribution is shown in the private chart panel
(`apps/web/components/session/ChatInterface.tsx`) and stored in `geo_dataset.attribution`.

## Safety properties
- The Worker reads `geo_place` only when `geo_dataset.status = 'complete'`. Until then (or if the
  migration is missing) lookups return `unavailable` and chat behaves as with `AI_CHAT_GEOCODER = "offline"`.
  So the Worker can be deployed before, during or after the import.
- One indexed query per lookup (≤ 12 keys, `LIMIT 60`) plus a per-isolate cache (24 h, 1 000 entries).
  Lookups happen only on private birth-intake turns.
- Ambiguous names (Springfield, Hyderabad) return numbered options; a region that contradicts
  the place ("Meerut, Texas") never matches.

## D1 usage-limit check (do this first)
Cloudflare dashboard → Workers & Pages → D1 → `zeal-chat-db` → Metrics; note the plan and current size.

| | Free | Paid |
|---|---|---|
| Rows written / day | 100 000 | no daily cap (50 M / month included) |
| Database size | 500 MB | 10 GB |

The full `cities5000` import writes about **264 000 rows** (69 564 places + 194 917 name keys) and
adds about **20 MB**. The builder refuses to run if the estimated size exceeds 90 % of the plan
limit, and on `--plan free` splits the import into parts of at most 90 000 rows (one part per UTC day).

## Steps (operator, after approval)
1. Download (from a workstation, not CI) into this folder — these files are git-ignored:
   `https://download.geonames.org/export/dump/cities5000.zip` (unzip) and `admin1CodesASCII.txt`.
2. Build: `node build-import.mjs --cities cities5000.txt --admin1 admin1CodesASCII.txt --plan paid --out out`
   (or `--plan free`). Check `out/manifest.json`.
3. Apply the schema: `npx wrangler d1 migrations apply zeal-chat-db --remote` (applies 013 only).
4. Import: `npx wrangler d1 execute zeal-chat-db --remote --file out/part-001.sql` (repeat per part,
   one per UTC day on the free plan).
5. Verify:
   ```sql
   SELECT id, status, place_rows, name_rows FROM geo_dataset;
   SELECT COUNT(*) FROM geo_place;  SELECT COUNT(*) FROM geo_place_name;
   SELECT p.name, p.admin1_name, p.timezone FROM geo_place_name n JOIN geo_place p ON p.id = n.place_id
    WHERE n.key IN ('meerut', 'bulandshahr');
   ```
   Expect `status = complete`, counts equal to the manifest, and both cities in `Asia/Kolkata`.
6. `AI_CHAT_GEOCODER = "geonames"` is already set in `wrangler.toml`; it takes effect on the next Worker deploy.

## Rollback
Set `AI_CHAT_GEOCODER = "offline"` and redeploy, or `UPDATE geo_dataset SET status = 'loading'`
(instant, no deploy). Dropping the tables is not required.

## Refresh
Re-run steps 1–4: rows use `INSERT OR REPLACE`, the dataset id is dated, and lookups keep working during
the refresh because the earlier `complete` row remains. Delete the older `geo_dataset` row afterwards.
