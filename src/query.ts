import type { ApiEndpoint, ApiParam, ApiShared, ApiSnapshot } from './types.ts'
import { compareKeys } from './project.ts'

export interface EndpointEntry {
  key: string
  endpoint: ApiEndpoint
}

export interface FieldHit {
  scope: string
  param: ApiParam
}

export interface EndpointMatch {
  entry: EndpointEntry
  hits: FieldHit[]
}

export interface EndpointSummary {
  key: string
  name: string
  description?: string
}

export interface SelectedEndpoint extends ApiEndpoint {
  key: string
}

export function endpointEntries(snapshot: ApiSnapshot): EndpointEntry[] {
  return Object.keys(snapshot.endpoints)
    .sort(compareKeys)
    .map((key) => ({ key, endpoint: snapshot.endpoints[key] }))
}

export function listEntries(snapshot: ApiSnapshot): EndpointSummary[] {
  return endpointEntries(snapshot).map((entry) => {
    const summary: EndpointSummary = { key: entry.key, name: entry.endpoint.name }
    if (entry.endpoint.description !== undefined) {
      summary.description = entry.endpoint.description
    }
    return summary
  })
}

export function summaryLine(entry: EndpointEntry): string {
  return `${entry.key} - ${entry.endpoint.name}`
}

export function matchEndpoints(snapshot: ApiSnapshot, query: string): EndpointMatch[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return []

  const matches: EndpointMatch[] = []
  for (const entry of endpointEntries(snapshot)) {
    const endpointMatched =
      includes(entry.key, needle) ||
      includes(entry.endpoint.name, needle) ||
      includes(entry.endpoint.description ?? '', needle)
    const hits = fieldHits(entry.endpoint, needle)
    if (endpointMatched || hits.length > 0) {
      matches.push({ entry, hits: endpointMatched ? [] : hits })
    }
  }
  return matches
}

export function selectEndpoints(matches: EndpointMatch[]): SelectedEndpoint[] {
  return matches.map((match) => ({ key: match.entry.key, ...match.entry.endpoint }))
}

export function formatShow(matches: EndpointMatch[], shared: ApiShared): string {
  return matches.map((match) => formatEndpoint(match.entry, shared)).join('\n\n---\n\n')
}

export function formatSearch(matches: EndpointMatch[]): string {
  const blocks: string[] = []
  for (const match of matches) {
    const lines = [summaryLine(match.entry)]
    for (const hit of match.hits) {
      lines.push(`  ${hit.scope} ${formatParam(hit.param)}`)
    }
    blocks.push(lines.join('\n'))
  }
  return blocks.join('\n\n')
}

function formatEndpoint(entry: EndpointEntry, shared: ApiShared): string {
  const endpoint = entry.endpoint
  const lines = [summaryLine(entry)]
  if (endpoint.description !== undefined && endpoint.description !== '') {
    lines.push(`  description: ${oneLine(endpoint.description)}`)
  }

  const request = endpoint.request
  if (request !== undefined) {
    lines.push('  request')
    pushSection(lines, 'query', request.query)
    pushSection(lines, 'body', request.body)
    pushSection(lines, 'header', request.header)
    pushSection(lines, 'restful', request.restful)
  }

  if (endpoint.responses !== undefined) {
    lines.push('  responses')
    for (const name of Object.keys(endpoint.responses).sort(compareKeys)) {
      lines.push(`    ${name}`)
      for (const param of endpoint.responses[name]) {
        lines.push(`      ${formatParam(param)}`)
      }
    }
  }

  lines.push(
    '  shared',
    `    auth: ${shared.auth.join(', ')}`,
    `    envelope: ${shared.envelope.join(', ')}`,
  )
  return lines.join('\n')
}

function pushSection(lines: string[], name: string, params: ApiParam[] | undefined): void {
  if (params === undefined || params.length === 0) return
  lines.push(`    ${name}`)
  for (const param of params) lines.push(`      ${formatParam(param)}`)
}

function formatParam(param: ApiParam): string {
  const [key, type, description, required] = param
  const requiredText = required === 1 ? 'required' : 'optional'
  const descriptionText = description === '' ? '' : ` - ${oneLine(description)}`
  return `${key}: ${type || 'any'} (${requiredText})${descriptionText}`
}

function fieldHits(endpoint: ApiEndpoint, needle: string): FieldHit[] {
  const hits: FieldHit[] = []
  const request = endpoint.request
  if (request !== undefined) {
    collectHits(hits, 'request query', request.query, needle)
    collectHits(hits, 'request body', request.body, needle)
    collectHits(hits, 'request header', request.header, needle)
    collectHits(hits, 'request restful', request.restful, needle)
  }
  for (const [name, params] of Object.entries(endpoint.responses ?? {})) {
    collectHits(hits, `response ${name}`, params, needle)
  }
  return hits
}

function collectHits(
  hits: FieldHit[],
  scope: string,
  params: ApiParam[] | undefined,
  needle: string,
): void {
  for (const param of params ?? []) {
    if (includes(param[0], needle) || includes(param[2], needle)) {
      hits.push({ scope, param })
    }
  }
}

function includes(value: string, needle: string): boolean {
  return value.toLowerCase().includes(needle)
}

function oneLine(value: string): string {
  return value.replaceAll('\r\n', '\\n').replaceAll('\n', '\\n')
}
