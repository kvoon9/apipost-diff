---
name: api-diff
description: 'Query, diff, and refresh this repo''s ApiPost API contract snapshots with the apipost CLI. Use whenever the user mentions Apipost or API 文档/接口文档/接口契约, asks what an endpoint or field takes or returns, reports a backend change, asks to sync or refresh API docs, or before changing request/response types, params, or status enums — even when they never name the tool.'
---

# API diff

This repo keeps ApiPost share snapshots in the configured data directory
(default `api-reference/`), one JSON file per source listed in
`apipost.json`. The `apipost` CLI pulls the live share, diffs it against the
committed snapshot, and queries the contract offline. The snapshots are
committed, so `git diff` shows exactly what the backend changed.

## Commands

```sh
apipost pull            # fetch every source in apipost.json, rewrite snapshots
apipost diff            # pull live shares, compare with committed snapshots
apipost list            # METHOD /path - name for every endpoint
apipost show renew      # full detail of endpoints matching "renew"
apipost search renew    # only the fields matching "renew"
apipost init            # write a starter apipost.json
```

Exit codes: 0 no differences, 1 differences or no matches, 2 usage error or
failed source. `--source subuser,account` narrows to those sources,
`--config <path>` points at another config, `--json` makes list, show, and
search machine readable.

## What to run, by intent

Backend announced a change, or you are about to change a request/response
type, a param, or a status enum: run `apipost diff`. Exit 1 means the
documented contract moved. Summarize which endpoints changed and which
fields moved, then update the repo's own types before coding.

A field meaning looks stale or surprising: run `apipost diff` first. If it
reports the field, the snapshot already reflects the live share; if the
snapshot is behind, run `apipost pull` and diff again.

You need an endpoint's params or response fields: run `apipost show <word>`.
Matching is a case-insensitive substring across endpoint key, name,
description, and every field key and description. `search` prints just the
matching fields with their scope, which is faster to read when several
endpoints match. Report endpoint counts from `apipost list | wc -l` or the
length of `apipost list --json`; never count by eye.

A new share must be tracked: add `"id": "issueId"` under `sources` in
`apipost.json`, then `apipost pull`. The issueId is the last path segment of
the share URL, so `docs.apipost.net/docs/detail/739e2fbb6870000` means
`739e2fbb6870000`.

## Reading the output

A diff block starts with `name` or `description` when those changed, then
per-parameter lines scoped `request query`, `request body`, `request
header`, `request restful`, or `response <example>`. Each line shows
`field: old -> new` where the left side is the committed snapshot and the
right side is the live share. Added and removed endpoints and params are
marked as such.

Snapshots keep only what the diff compares. Endpoint keys are `METHOD /path`
with the origin and query stripped. Params are `[key, type, description,
required]` tuples sorted by key. The shared auth keys (`appid`, `et`,
`sign`, `token`) and the `errcode`/`errmsg`/`data` envelope are dropped, and
response fields are stored relative to `data`. Two targets with the same
method and path both survive; later ones get a ` #2`, ` #3` suffix. Example
values are not stored; `request bodyExample` lines are stored verbatim.

## Limits

The snapshots document the contract written in the share, not the server. A
field missing from the share can still exist at runtime. `diff` never writes
files; `pull` does.
