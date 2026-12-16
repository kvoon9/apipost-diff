import type { ApiEndpoint, ApiParam, ApiSnapshot } from './types.ts'
import { compareKeys } from './project.ts'

export interface EndpointChange {
  key: string
  lines: string[]
}

export interface SnapshotDiff {
  changed: EndpointChange[]
  added: string[]
  removed: string[]
}

interface RequestSection {
  name: string
  read: (endpoint: ApiEndpoint) => ApiParam[] | undefined
}

const REQUEST_SECTIONS: RequestSection[] = [
  { name: 'query', read: (endpoint) => endpoint.request?.query },
  { name: 'body', read: (endpoint) => endpoint.request?.body },
  { name: 'header', read: (endpoint) => endpoint.request?.header },
  { name: 'restful', read: (endpoint) => endpoint.request?.restful },
]

const PARAM_FIELDS: { name: string; index: 1 | 2 | 3 }[] = [
  { name: 'type', index: 1 },
  { name: 'description', index: 2 },
  { name: 'required', index: 3 },
]

export function diffSnapshots(base: ApiSnapshot, live: ApiSnapshot): SnapshotDiff {
  const changed: EndpointChange[] = []
  const added: string[] = []
  const removed: string[] = []

  for (const key of Object.keys(live.endpoints).sort(compareKeys)) {
    const before = base.endpoints[key]
    const after = live.endpoints[key]
    if (before === undefined) {
      added.push(key)
      continue
    }
    const lines = diffEndpoint(before, after)
    if (lines.length > 0) changed.push({ key, lines })
  }
  for (const key of Object.keys(base.endpoints).sort(compareKeys)) {
    if (live.endpoints[key] === undefined) removed.push(key)
  }

  return { changed, added, removed }
}

export function isEmptyDiff(diff: SnapshotDiff): boolean {
  return diff.changed.length === 0 && diff.added.length === 0 && diff.removed.length === 0
}

export function formatSourceDiff(sourceId: string, diff: SnapshotDiff): string {
  if (isEmptyDiff(diff)) return `[${sourceId}] no API changes`

  const lines = [
    `[${sourceId}] ${diff.changed.length} endpoint changed, ${diff.added.length} added, ${diff.removed.length} removed`,
  ]
  for (const change of diff.changed) lines.push(`changed  ${change.key}`, ...change.lines)
  for (const key of diff.added) lines.push(`added    ${key}`)
  for (const key of diff.removed) lines.push(`removed  ${key}`)
  return lines.join('\n')
}

function diffEndpoint(before: ApiEndpoint, after: ApiEndpoint): string[] {
  const lines: string[] = []

  if (before.name !== after.name) {
    lines.push(`  name  ${oneLine(before.name)} -> ${oneLine(after.name)}`)
  }
  const beforeDescription = before.description ?? ''
  const afterDescription = after.description ?? ''
  if (beforeDescription !== afterDescription) {
    lines.push(`  description  ${oneLine(beforeDescription)} -> ${oneLine(afterDescription)}`)
  }

  for (const section of REQUEST_SECTIONS) {
    lines.push(
      ...diffParams(
        paramsByKey(section.read(before)),
        paramsByKey(section.read(after)),
        `request ${section.name}`,
      ),
    )
  }

  lines.push(...diffBodyExample(before.request?.bodyExample, after.request?.bodyExample))

  const beforeExamples = examplesByKey(before)
  const afterExamples = examplesByKey(after)
  const names = [...new Set([...beforeExamples.keys(), ...afterExamples.keys()])].sort(compareKeys)
  for (const name of names) {
    lines.push(
      ...diffParams(
        beforeExamples.get(name) ?? new Map(),
        afterExamples.get(name) ?? new Map(),
        `response ${name}`,
      ),
    )
  }

  return lines
}

function examplesByKey(endpoint: ApiEndpoint): Map<string, Map<string, ApiParam>> {
  const examples = new Map<string, Map<string, ApiParam>>()
  for (const [name, params] of Object.entries(endpoint.responses ?? {})) {
    examples.set(name, paramsByKey(params))
  }
  return examples
}

function paramsByKey(params: ApiParam[] | undefined): Map<string, ApiParam> {
  const index = new Map<string, ApiParam>()
  for (const param of params ?? []) index.set(param[0], param)
  return index
}

function diffParams(
  before: Map<string, ApiParam>,
  after: Map<string, ApiParam>,
  scope: string,
): string[] {
  const lines: string[] = []
  const keys = [...new Set([...before.keys(), ...after.keys()])].sort(compareKeys)
  for (const key of keys) {
    const oldParam = before.get(key)
    const newParam = after.get(key)
    if (oldParam === undefined) {
      lines.push(`  ${scope} ${key}`, '    added')
      continue
    }
    if (newParam === undefined) {
      lines.push(`  ${scope} ${key}`, '    removed')
      continue
    }
    const changes = compareParam(oldParam, newParam)
    if (changes.length > 0) lines.push(`  ${scope} ${key}`, ...changes)
  }
  return lines
}

function compareParam(before: ApiParam, after: ApiParam): string[] {
  const changes: string[] = []
  for (const field of PARAM_FIELDS) {
    const oldValue = String(before[field.index])
    const newValue = String(after[field.index])
    if (oldValue !== newValue) {
      changes.push(`    ${field.name}: ${oneLine(oldValue)} -> ${oneLine(newValue)}`)
    }
  }
  return changes
}

function oneLine(value: string): string {
  const text = value.replaceAll('\r\n', '\\n').replaceAll('\n', '\\n')
  return text === '' ? '(empty)' : text
}

function diffBodyExample(before: string[] | undefined, after: string[] | undefined): string[] {
  const oldLines = before ?? []
  const newLines = after ?? []
  if (oldLines.join('\n') === newLines.join('\n')) return []

  const lines = ['  request bodyExample']
  if (oldLines.length > MAX_EXAMPLE_LINES || newLines.length > MAX_EXAMPLE_LINES) {
    lines.push(`    ${oldLines.length} lines -> ${newLines.length} lines`)
    return lines
  }
  for (const operation of lineDiff(oldLines, newLines)) lines.push(`    ${operation}`)
  return lines
}

const MAX_EXAMPLE_LINES = 400

function lineDiff(oldLines: string[], newLines: string[]): string[] {
  const width = newLines.length + 1
  const table = new Uint32Array((oldLines.length + 1) * width)
  const at = (i: number, j: number) => table[i * width + j] ?? 0

  for (let i = oldLines.length - 1; i >= 0; i--) {
    for (let j = newLines.length - 1; j >= 0; j--) {
      table[i * width + j] =
        oldLines[i] === newLines[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1))
    }
  }

  const operations: string[] = []
  let i = 0
  let j = 0
  while (i < oldLines.length && j < newLines.length) {
    if (oldLines[i] === newLines[j]) {
      i++
      j++
    } else if (at(i + 1, j) >= at(i, j + 1)) {
      operations.push(`- ${oldLines[i]}`)
      i++
    } else {
      operations.push(`+ ${newLines[j]}`)
      j++
    }
  }
  while (i < oldLines.length) operations.push(`- ${oldLines[i++]}`)
  while (j < newLines.length) operations.push(`+ ${newLines[j++]}`)
  return operations
}
