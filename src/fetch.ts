import { API_ORIGIN, type ApiSource } from './config.ts'
import { projectShare, type ProjectedShare } from './project.ts'
import type { ApiEnvelope, RawDetails, RawTree } from './types.ts'

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export async function fetchShare(
  source: ApiSource,
  fetchImpl: FetchLike = fetch,
): Promise<ProjectedShare> {
  const tree = await request<RawTree>(
    fetchImpl,
    `/doc/preview?issue_id=${encodeURIComponent(source.issueId)}`,
  )

  const targetIds = (tree.list ?? []).flatMap((item) =>
    item.target_type === 'api' && item.url !== undefined && item.target_id !== undefined
      ? [item.target_id]
      : [],
  )
  if (targetIds.length === 0) throw new Error(`share ${source.issueId} has no API endpoints`)

  const details = await request<RawDetails>(fetchImpl, '/doc/details', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ issue_id: source.issueId, target_ids: targetIds }),
  })

  const share = projectShare(details.list ?? [])
  if (Object.keys(share.endpoints).length === 0) {
    throw new Error(`share ${source.issueId} has no API endpoints`)
  }
  return share
}

async function request<Data>(
  fetchImpl: FetchLike,
  path: string,
  init?: RequestInit,
): Promise<Data> {
  const response = await fetchImpl(`${API_ORIGIN}${path}`, init)
  if (!response.ok) throw new Error(`${path} HTTP ${response.status}`)

  // SAFETY: ApiPost answers with this envelope; a non-zero code is rejected below.
  const envelope = (await response.json()) as ApiEnvelope<Data>
  if (envelope.code !== 0) {
    throw new Error(`${path} returned code=${envelope.code} msg=${envelope.msg ?? ''}`)
  }
  if (envelope.data === undefined) throw new Error(`${path} returned no data`)
  return envelope.data
}
