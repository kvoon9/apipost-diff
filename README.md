# apipost-diff

[![pkg.pr.new](https://pkg.pr.new/badge/kvoon9/apipost-diff)](https://pkg.pr.new/~/kvoon9/apipost-diff)

Pull [ApiPost](https://docs.apipost.net) share docs into compact JSON snapshots, diff the live shares against the snapshots on disk, and query the documented API from the terminal.

One snapshot file per source sits in the configured data directory. `pull`
and `diff` are the only commands that touch the network, and they fetch
their sources concurrently.

## Install

```sh
npm install -g apipost-diff
```

Requires Node 20 or later. The package has no runtime dependencies.

Every commit and pull request also gets a preview release through
[pkg.pr.new](https://pkg.pr.new), no npm account needed:

```sh
npm install -g https://pkg.pr.new/kvoon9/apipost-diff@<commit-sha>
```

For Claude Code and similar agents, copy `skill/api-diff/` into the repo's
`.claude/skills/` directory so the agent knows when and how to run the CLI.

## Get started

```sh
apipost init      # write apipost.json with two example sources
apipost pull      # fetch every configured source into <dir>/<sourceId>.json
apipost diff      # compare live shares with the snapshots on disk
apipost list      # METHOD /path - name for every endpoint
apipost show user_id
apipost search renew
```

## Config

`apipost.json` names the sources. The CLI reads the path given with
`--config <path>`, or the nearest `apipost.json` walking up from the working
directory. With no config file, every command exits 2 and suggests
`apipost init`.

| Field     | Type   | Default         | Meaning                                                       |
| --------- | ------ | --------------- | ------------------------------------------------------------- |
| `dir`     | string | `api-reference` | Data directory, resolved relative to the config file.         |
| `sources` | object | required        | Map of source id to ApiPost share id. Order sets report order. |

```json
{
  "dir": "api-reference",
  "sources": {
    "subuser": "6d697c60e879000",
    "account": "6b422693a869000"
  }
}
```

Snapshots are written to `<dir>/<sourceId>.json` next to the config file.
`apipost init` writes this starter config into the working directory and
refuses to overwrite an existing config.

## Commands

### pull

Fetch every selected source from ApiPost and write its snapshot. Sources run
concurrently, and a failure in one source does not stop the others. One
progress line per source goes to stderr in config order.

```sh
apipost pull
apipost pull --source subuser
```

### diff

Fetch every selected source, project it, and compare it with the snapshot on
disk. Reports go to stdout in config order. Changed endpoints print field by
field, and request body examples print as a line diff.

```sh
apipost diff
apipost diff --source account
```

### list

Print `METHOD /path - name` for every endpoint, sorted by key. `--json`
prints an array of `{key, name, description?}` summaries.

### show

Print the full document of every endpoint that matches the query. The match is
a case-insensitive substring across the endpoint key, name, description, and
every field key and description. Multiple matches are separated by `---`.
`--json` prints the endpoints with their key added.

```sh
apipost show device-get-detail
```

### search

Print only the fields that match the query, each with its scope:

```sh
apipost search 是否在线
```

```text
POST /v2/subuser/device-get-detail - 获取设备信息
  response 成功 device.online: boolean (optional) - 是否在线
```

`show` and `search` exit 1 when nothing matches.

## Exit codes

| Code | Meaning                                                     |
| ---- | ----------------------------------------------------------- |
| 0    | Success                                                     |
| 1    | `diff` found differences, or `show` and `search` found nothing |
| 2    | Usage error, config problem, or a failed source             |

`pull` and `diff` exit 2 when any selected source fails, even when other
sources succeeded. `--source` takes a comma-separated list of source ids, for
example `--source subuser,account`, and exits 2 for an unknown id.

## Snapshot schema

```ts
type ApiParam = [key: string, type: string, description: string, required: 0 | 1]

interface ApiEndpoint {
  name: string
  description?: string
  request?: {
    query?: ApiParam[]
    body?: ApiParam[]
    bodyExample?: string[] // raw request body, one line per array entry
    header?: ApiParam[]
    restful?: ApiParam[]
  }
  responses?: Record<string, ApiParam[]> // response example name -> fields
}

interface ApiSnapshot {
  source: string // https://docs.apipost.net/docs/detail/<issueId>
  issueId: string
  shared: {
    auth: string[] // ['appid', 'et', 'sign', 'token']
    envelope: string[] // ['errcode', 'errmsg', 'data']
  }
  endpoints: Record<string, ApiEndpoint> // key: "METHOD /path"
}
```

The projection keeps only items with `target_type === 'api'` and a URL.
Endpoint keys use the uppercase method and the URL pathname, so origins and
queries never enter the snapshot. The shared auth query keys are dropped from
`request.query`, empty request sections are omitted, the shared response
envelope rows are dropped, and the `data.` prefix is stripped from response
fields.

`request.bodyExample` keeps the raw request body one line per array entry
after newline normalization, comments included, and is omitted when the body
is blank. Response example values, the folder tree, and user metadata are not
stored. Params are tuples sorted by key; endpoints sort by key and response
examples sort by name.

ApiPost can list two targets with the same method and path. The first name in
code-point order keeps the plain key and later ones get a ` #2`, ` #3`
suffix, so no documented target disappears.

## Library usage

The package ships `dist/index.mjs` with `dist/index.d.mts` types. Config,
fetching, projection, diffing, and querying are all importable:

```js
import {
  createSnapshot,
  diffSnapshots,
  fetchShare,
  formatSourceDiff,
  isEmptyDiff,
  loadConfig,
  readSnapshot,
} from 'apipost-diff'

const config = loadConfig('./apipost.json')
const source = config.sources[0]
const live = createSnapshot(source, await fetchShare(source))
const diff = diffSnapshots(readSnapshot(source, config.dataDir), live)
if (!isEmptyDiff(diff)) console.log(formatSourceDiff(source.id, diff))
```

`fetchShare(source, fetchImpl?)` takes an injectable `fetch`, so tests can run
offline. `findConfigPath(startDir)` and `loadConfig(path)` expose the config
resolution, and every snapshot function takes the data directory explicitly.

## Development

```sh
pnpm install
pnpm build   # esbuild bundles src/cli.ts and src/index.ts, tsc emits dist/*.d.mts
pnpm test    # build, then vitest against offline fixtures
pnpm check   # tsc --noEmit
pnpm bench   # timings for pull (network), diff, list, show, search
```

Tests never reach the network: `tests/fixtures` holds a config and copies of
the committed snapshots, and the CLI smoke test drives `dist/cli.mjs` through
`child_process`.
