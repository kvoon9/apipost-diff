#!/usr/bin/env node
import { existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import {
  CONFIG_FILENAME,
  STARTER_CONFIG,
  findConfigPath,
  loadConfig,
  type ApiSource,
  type ResolvedConfig,
} from './config.ts'
import { diffSnapshots, formatSourceDiff, isEmptyDiff } from './diff.ts'
import { fetchShare } from './fetch.ts'
import { formatSearch, formatShow, listEntries, matchEndpoints, selectEndpoints } from './query.ts'
import { createSnapshot, pullSource, readSnapshot } from './snapshot.ts'

declare const APIPOST_VERSION: string

const USAGE = `apipost: pull, diff, and query ApiPost share snapshots.

Usage:
  apipost init
  apipost pull [--source <id,id,...>] [--config <path>]
  apipost diff [--source <id,id,...>] [--config <path>]
  apipost list [--source <id,id,...>] [--config <path>] [--json]
  apipost show <query> [--source <id,id,...>] [--config <path>] [--json]
  apipost search <query> [--source <id,id,...>] [--config <path>] [--json]

Options:
  --source   Comma-separated source ids from apipost.json. Default: every configured source.
  --config   Path to apipost.json. Default: the nearest apipost.json at or above the working directory.
  --json     Print machine-readable JSON (list, show, search).
  --version  Print the package version.
  --help     Print this usage.

Exit codes: 0 success, 1 differences or no matches, 2 usage or failure.
`

const COMMANDS = new Set(['pull', 'diff', 'list', 'show', 'search', 'init'])

async function main(argv: string[]): Promise<number> {
  let values: {
    source?: string
    config?: string
    json?: boolean
    version?: boolean
    help?: boolean
  }
  let positionals: string[]
  try {
    const parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        source: { type: 'string' },
        config: { type: 'string' },
        json: { type: 'boolean' },
        version: { type: 'boolean', short: 'v' },
        help: { type: 'boolean', short: 'h' },
      },
    })
    values = parsed.values
    positionals = parsed.positionals
  } catch (error) {
    writeError(`${errorText(error)}\n\n${USAGE}`)
    return 2
  }

  if (values.help === true) {
    writeOut(USAGE)
    return 0
  }
  if (values.version === true) {
    writeOut(`${APIPOST_VERSION}\n`)
    return 0
  }

  const [command, ...rest] = positionals
  if (command === undefined) return usageError('missing command')
  if (!COMMANDS.has(command)) return usageError(`unknown command: ${command}`)

  const json = values.json === true
  if (json && command !== 'list' && command !== 'show' && command !== 'search') {
    return usageError(`--json does not apply to ${command}`)
  }
  if (command !== 'show' && command !== 'search' && rest.length > 0) {
    return usageError(`${command} takes no positional arguments`)
  }
  if ((command === 'show' || command === 'search') && rest.length === 0) {
    return usageError(`${command} needs a query`)
  }
  if (command === 'init') {
    if (values.source !== undefined || values.config !== undefined) {
      return usageError('--source and --config do not apply to init')
    }
    return runInit()
  }

  let config: ResolvedConfig
  try {
    config = resolveConfig(values.config)
  } catch (error) {
    return usageError(errorText(error))
  }

  const selected = selectSources(config, values.source)
  if (typeof selected === 'string') return usageError(selected)

  try {
    if (command === 'pull') return await runPull(selected, config)
    if (command === 'diff') return await runDiff(selected, config)
    if (command === 'list') return runList(selected, config, json)
    return runQuery(selected, config, command, rest.join(' '), json)
  } catch (error) {
    writeError(`failed: ${errorText(error)}`)
    return 2
  }
}

function resolveConfig(flag: string | undefined): ResolvedConfig {
  const cwd = process.cwd()
  const path = flag !== undefined ? resolve(flag) : findConfigPath(cwd)
  if (path === undefined) {
    throw new Error(`no apipost.json found at or above ${cwd}; run "apipost init" to create one`)
  }
  return loadConfig(path)
}

function selectSources(config: ResolvedConfig, flag: string | undefined): ApiSource[] | string {
  if (flag === undefined) return config.sources
  const wanted = flag.split(',')
  const unknown = wanted.find((id) => !config.sources.some((source) => source.id === id))
  if (unknown !== undefined) return `unknown source: ${unknown}`
  const set = new Set(wanted)
  return config.sources.filter((source) => set.has(source.id))
}

function runInit(): number {
  const path = resolve(process.cwd(), CONFIG_FILENAME)
  if (existsSync(path)) {
    writeError(`refusing to overwrite existing config ${path}`)
    return 2
  }
  writeFileSync(path, STARTER_CONFIG)
  writeError(`wrote ${path}`)
  return 0
}

async function runPull(sources: ApiSource[], config: ResolvedConfig): Promise<number> {
  const settled = await Promise.allSettled(
    sources.map((source) => pullSource(source, config.dataDir)),
  )
  let code = 0
  for (const [index, result] of settled.entries()) {
    // SAFETY: allSettled returns one result per input source, in order.
    const source = sources[index] as ApiSource
    if (result.status === 'fulfilled') {
      const { endpointCount, path, bytes } = result.value
      writeError(`[${source.id}] ${endpointCount} endpoints -> ${path} (${bytes} bytes)`)
    } else {
      writeError(`[${source.id}] failed: ${errorText(result.reason)}`)
      code = 2
    }
  }
  return code
}

async function runDiff(sources: ApiSource[], config: ResolvedConfig): Promise<number> {
  const settled = await Promise.allSettled(
    sources.map(async (source) => {
      const live = createSnapshot(source, await fetchShare(source))
      return diffSnapshots(readSnapshot(source, config.dataDir), live)
    }),
  )
  let code = 0
  for (const [index, result] of settled.entries()) {
    // SAFETY: allSettled returns one result per input source, in order.
    const source = sources[index] as ApiSource
    if (result.status === 'rejected') {
      writeError(`[${source.id}] failed: ${errorText(result.reason)}`)
      code = 2
      continue
    }
    writeOut(`${formatSourceDiff(source.id, result.value)}\n`)
    if (!isEmptyDiff(result.value)) code = Math.max(code, 1)
  }
  return code
}

function runList(sources: ApiSource[], config: ResolvedConfig, json: boolean): number {
  const entries = sources.flatMap((source) => listEntries(readSnapshot(source, config.dataDir)))
  if (json) {
    writeOut(`${JSON.stringify(entries, null, 2)}\n`)
    return 0
  }
  for (const entry of entries) writeOut(`${entry.key} - ${entry.name}\n`)
  return 0
}

function runQuery(
  sources: ApiSource[],
  config: ResolvedConfig,
  command: string,
  query: string,
  json: boolean,
): number {
  const snapshots = sources.map((source) => readSnapshot(source, config.dataDir))
  const matches = snapshots.flatMap((snapshot) => matchEndpoints(snapshot, query))
  if (matches.length === 0) {
    writeError(`no endpoint matches "${query}"`)
    return 1
  }

  if (json) {
    writeOut(`${JSON.stringify(selectEndpoints(matches), null, 2)}\n`)
    return 0
  }

  const shared = snapshots[0].shared
  writeOut(`${command === 'show' ? formatShow(matches, shared) : formatSearch(matches)}\n`)
  return 0
}

function usageError(message: string): number {
  writeError(`${message}\n\n${USAGE}`)
  return 2
}

function errorText(value: unknown): string {
  return value instanceof Error ? value.message : String(value)
}

function writeOut(text: string): void {
  process.stdout.write(text)
}

function writeError(text: string): void {
  process.stderr.write(`${text}\n`)
}

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  writeError(`failed: ${errorText(error)}`)
  process.exitCode = 1
}
