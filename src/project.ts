import type {
  ApiEndpoint,
  ApiParam,
  ApiRequest,
  ApiShared,
  RawApiItem,
  RawExample,
  RawParam,
  RawRequest,
} from './types.ts'

export const AUTH_KEYS = ['appid', 'et', 'sign', 'token']

export const ENVELOPE_KEYS = ['errcode', 'errmsg', 'data']

const AUTH = new Set(AUTH_KEYS)
const ENVELOPE = new Set(ENVELOPE_KEYS)
const KEEP_ALL: ReadonlySet<string> = new Set()

export interface ProjectedShare {
  endpoints: Record<string, ApiEndpoint>
  shared: ApiShared
}

export function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function endpointKey(item: RawApiItem): string {
  const method = String(item.method ?? '').toUpperCase()
  return `${method} ${pathnameOf(String(item.url ?? ''))}`
}

export function projectShare(items: RawApiItem[]): ProjectedShare {
  const groups = new Map<string, RawApiItem[]>()
  for (const item of items) {
    const url = item.url?.trim() ?? ''
    if (item.target_type !== 'api' || url === '') continue
    const key = endpointKey(item)
    const group = groups.get(key)
    if (group === undefined) groups.set(key, [item])
    else group.push(item)
  }

  const unsorted: Record<string, ApiEndpoint> = {}
  for (const [key, group] of groups) {
    group.sort((a, b) => compareKeys(String(a.name ?? ''), String(b.name ?? '')))
    for (const [index, item] of group.entries()) {
      const assigned = index === 0 ? key : `${key} #${index + 1}`
      unsorted[assigned] = projectEndpoint(item)
    }
  }

  const endpoints: Record<string, ApiEndpoint> = {}
  for (const key of Object.keys(unsorted).sort(compareKeys)) {
    endpoints[key] = unsorted[key]
  }

  return {
    endpoints,
    shared: { auth: [...AUTH_KEYS], envelope: [...ENVELOPE_KEYS] },
  }
}

function pathnameOf(url: string): string {
  const text = url.trim()
  try {
    return new URL(text).pathname || '/'
  } catch {
    return text.split('?')[0].split('#')[0] || '/'
  }
}

function projectEndpoint(item: RawApiItem): ApiEndpoint {
  const endpoint: ApiEndpoint = { name: String(item.name ?? '') }

  const description = String(item.description ?? '')
  if (description !== '') endpoint.description = description

  const request = projectRequest(item.request)
  if (request !== undefined) endpoint.request = request

  const responses = projectResponses(item.response?.example)
  if (responses !== undefined) endpoint.responses = responses

  return endpoint
}

function projectRequest(request: RawRequest | undefined): ApiRequest | undefined {
  if (request === undefined) return undefined

  const projected: ApiRequest = {}
  const query = projectParams(request.query?.parameter, AUTH)
  const body = projectParams(request.body?.raw_parameter, KEEP_ALL)
  const bodyExample = projectBodyExample(request.body?.raw)
  const header = projectParams(request.header?.parameter, KEEP_ALL)
  const restful = projectParams(request.restful?.parameter, KEEP_ALL)

  if (query.length > 0) projected.query = query
  if (body.length > 0) projected.body = body
  if (bodyExample !== undefined) projected.bodyExample = bodyExample
  if (header.length > 0) projected.header = header
  if (restful.length > 0) projected.restful = restful

  return Object.keys(projected).length > 0 ? projected : undefined
}

function projectBodyExample(raw: string | undefined): string[] | undefined {
  const text = (raw ?? '').replaceAll('\r\n', '\n').replaceAll('\r', '\n').trim()
  return text === '' ? undefined : text.split('\n')
}

function projectResponses(
  examples: RawExample[] | undefined,
): Record<string, ApiParam[]> | undefined {
  const entries = (examples ?? [])
    .map((example) => ({
      name: String(example.expect?.name || 'default'),
      fields: projectResponseParams(example.raw_parameter),
    }))
    .filter((entry) => entry.fields.length > 0)
    .sort((a, b) => compareKeys(a.name, b.name))

  if (entries.length === 0) return undefined

  const responses: Record<string, ApiParam[]> = {}
  for (const entry of entries) responses[entry.name] = entry.fields
  return responses
}

function projectResponseParams(params: RawParam[] | undefined): ApiParam[] {
  const fields = projectParams(params, ENVELOPE).map((param): ApiParam => [
    stripDataPrefix(param[0]),
    param[1],
    param[2],
    param[3],
  ])
  return fields.filter((param) => param[0] !== '').sort((a, b) => compareKeys(a[0], b[0]))
}

function stripDataPrefix(key: string): string {
  return key.startsWith('data.') ? key.slice('data.'.length) : key
}

function projectParams(params: RawParam[] | undefined, drop: ReadonlySet<string>): ApiParam[] {
  const projected: ApiParam[] = []
  for (const param of params ?? []) {
    const key = String(param.key ?? '').trim()
    if (key === '' || drop.has(key)) continue
    projected.push([
      key,
      param.field_type || param.schema?.type || '',
      param.description ?? '',
      Number(param.not_null) === 1 ? 1 : 0,
    ])
  }
  return projected.sort((a, b) => compareKeys(a[0], b[0]))
}
