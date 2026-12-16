import { readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { sourceUrl, type ApiSource } from './config.ts'
import { fetchShare, type FetchLike } from './fetch.ts'
import type { ApiSnapshot } from './types.ts'
import type { ProjectedShare } from './project.ts'

export interface SnapshotWrite {
  path: string
  bytes: number
}

export interface PullResult extends SnapshotWrite {
  snapshot: ApiSnapshot
  endpointCount: number
}

export function snapshotPath(source: ApiSource, dataDir: string): string {
  return join(dataDir, `${source.id}.json`)
}

export function createSnapshot(source: ApiSource, share: ProjectedShare): ApiSnapshot {
  return {
    source: sourceUrl(source),
    issueId: source.issueId,
    shared: share.shared,
    endpoints: share.endpoints,
  }
}

export function readSnapshot(source: ApiSource, dataDir: string): ApiSnapshot {
  const path = snapshotPath(source, dataDir)
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    throw new Error(`cannot read ${path}; run apipost pull first`)
  }

  // SAFETY: snapshots on disk are written by this package's pull command.
  const parsed: Partial<ApiSnapshot> | null = JSON.parse(text)
  if (
    parsed === null ||
    parsed.source === undefined ||
    parsed.issueId === undefined ||
    parsed.shared === undefined ||
    parsed.endpoints === undefined
  ) {
    throw new Error(`${path} is not an ApiPost snapshot; run apipost pull`)
  }
  return {
    source: parsed.source,
    issueId: parsed.issueId,
    shared: parsed.shared,
    endpoints: parsed.endpoints,
  }
}

export async function writeSnapshot(
  source: ApiSource,
  snapshot: ApiSnapshot,
  dataDir: string,
): Promise<SnapshotWrite> {
  const path = snapshotPath(source, dataDir)
  await mkdir(dirname(path), { recursive: true })
  const text = `${JSON.stringify(snapshot, null, 2)}\n`
  await writeFile(path, text)
  return { path, bytes: Buffer.byteLength(text) }
}

export async function pullSource(
  source: ApiSource,
  dataDir: string,
  fetchImpl: FetchLike = fetch,
): Promise<PullResult> {
  const share = await fetchShare(source, fetchImpl)
  const snapshot = createSnapshot(source, share)
  const written = await writeSnapshot(source, snapshot, dataDir)
  return { ...written, snapshot, endpointCount: Object.keys(share.endpoints).length }
}
