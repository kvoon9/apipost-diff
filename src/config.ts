import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export const API_ORIGIN = 'https://docs.apipost.net'

export const CONFIG_FILENAME = 'apipost.json'

export const DEFAULT_DATA_DIR = 'api-reference'

export interface ApiSource {
  id: string
  issueId: string
}

export interface ResolvedConfig {
  path: string
  dataDir: string
  sources: ApiSource[]
}

export const STARTER_CONFIG = `${JSON.stringify(
  {
    dir: DEFAULT_DATA_DIR,
    sources: {
      subuser: '6d697c60e879000',
      account: '6b422693a869000',
    },
  },
  null,
  2,
)}\n`

export function findConfigPath(startDir: string): string | undefined {
  let dir = resolve(startDir)
  for (;;) {
    const candidate = join(dir, CONFIG_FILENAME)
    if (existsSync(candidate)) return candidate
    const parent = dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
}

export function loadConfig(configPath: string): ResolvedConfig {
  const path = resolve(configPath)
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    throw new Error(`cannot read config ${path}`)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new Error(
      `${path} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${path} must be a JSON object with a "sources" mapping`)
  }

  const record = parsed as { dir?: unknown; sources?: unknown }
  const dir = record.dir === undefined ? DEFAULT_DATA_DIR : record.dir
  if (typeof dir !== 'string' || dir === '') {
    throw new Error(`${path}: "dir" must be a non-empty string`)
  }

  return { path, dataDir: join(dirname(path), dir), sources: parseSources(record.sources, path) }
}

function parseSources(value: unknown, path: string): ApiSource[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${path}: "sources" must map source ids to share ids`)
  }

  const sources: ApiSource[] = []
  for (const [id, issueId] of Object.entries(value)) {
    if (id === '') throw new Error(`${path}: source ids must not be empty`)
    if (typeof issueId !== 'string' || issueId === '') {
      throw new Error(`${path}: source "${id}" must map to a non-empty share id`)
    }
    sources.push({ id, issueId })
  }
  if (sources.length === 0) {
    throw new Error(`${path}: "sources" must contain at least one source`)
  }
  return sources
}

export function sourceUrl(source: ApiSource): string {
  return `${API_ORIGIN}/docs/detail/${source.issueId}`
}
