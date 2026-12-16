#!/usr/bin/env node
// Timings for the built artifact in dist/. Run `pnpm build` first.
// Network steps hit the two real shares from the starter config; without a
// network they print an error for that step and the offline steps still run.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'

import {
  STARTER_CONFIG,
  diffSnapshots,
  formatSearch,
  formatShow,
  isEmptyDiff,
  listEntries,
  matchEndpoints,
  pullSource,
  readSnapshot,
} from '../dist/index.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const fixtureDir = join(root, 'tests', 'fixtures', 'api-reference')
const sources = Object.entries(JSON.parse(STARTER_CONFIG).sources).map(([id, issueId]) => ({
  id,
  issueId,
}))

const PULL_ROUNDS = 5
const OFFLINE_RUNS = 25

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

function ms(duration) {
  return duration < 10 ? duration.toFixed(3) : duration.toFixed(1)
}

function stat(values) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  return `${ms(median(values))} ms  (median of ${values.length} runs, range ${ms(min)} to ${ms(max)})`
}

function fail(step, error) {
  console.log(`${step}: FAILED ${error instanceof Error ? error.message : String(error)}`)
}

function describeError(error) {
  return error instanceof Error ? error.message : String(error)
}

const scratch = mkdtempSync(join(tmpdir(), 'apipost-bench-'))
try {
  console.log(`network: pulling ${sources.map((source) => source.id).join(' + ')} into ${scratch}`)

  async function timedPull(run) {
    const start = performance.now()
    const results = await run()
    return { duration: performance.now() - start, results }
  }

  const sequential = []
  const concurrent = []
  let lastCounts = null
  let networkBroken = false
  try {
    await timedPull(() => Promise.all(sources.map((source) => pullSource(source, scratch))))
  } catch (error) {
    networkBroken = true
    fail('pull warmup', error)
  }

  for (let round = 0; round < PULL_ROUNDS && !networkBroken; round++) {
    try {
      const run = await timedPull(async () => {
        const results = []
        for (const source of sources) results.push(await pullSource(source, scratch))
        return results
      })
      sequential.push(run.duration)
      lastCounts = run.results
    } catch (error) {
      networkBroken = true
      fail('pull sequential', error)
      break
    }
    try {
      const run = await timedPull(() =>
        Promise.all(sources.map((source) => pullSource(source, scratch))),
      )
      concurrent.push(run.duration)
      lastCounts = run.results
    } catch (error) {
      networkBroken = true
      fail('pull concurrent', error)
      break
    }
  }

  if (sequential.length > 0) console.log(`pull sequential: ${stat(sequential)}`)
  if (concurrent.length > 0) console.log(`pull concurrent: ${stat(concurrent)}`)
  if (lastCounts !== null) {
    const idByIssue = new Map(sources.map((source) => [source.issueId, source.id]))
    console.log(
      `pulled endpoint counts: ${lastCounts
        .map((result) => `${idByIssue.get(result.snapshot.issueId)}=${result.endpointCount}`)
        .join(', ')}`,
    )
  }

  const snapshots = new Map()
  for (const source of sources) {
    try {
      snapshots.set(source.id, readSnapshot(source, fixtureDir))
    } catch (error) {
      fail(`read committed snapshot ${source.id}`, error)
    }
  }

  for (const [id, snapshot] of snapshots) {
    const endpointCount = Object.keys(snapshot.endpoints).length
    const live = JSON.parse(JSON.stringify(snapshot))
    const check = diffSnapshots(snapshot, live)
    if (!isEmptyDiff(check)) {
      fail(`diff ${id}`, new Error('self-diff reports changes; snapshot or diff code is broken'))
      continue
    }
    const durations = []
    for (let run = 0; run < OFFLINE_RUNS; run++) {
      const start = performance.now()
      diffSnapshots(snapshot, live)
      durations.push(performance.now() - start)
    }
    console.log(`diff ${id} (${endpointCount} endpoints, no changes): ${stat(durations)}`)
  }

  if (snapshots.size > 0) {
    const all = [...snapshots.values()]
    const expected = all.reduce((sum, snapshot) => sum + Object.keys(snapshot.endpoints).length, 0)
    let count = 0
    const durations = []
    for (let run = 0; run < OFFLINE_RUNS; run++) {
      const start = performance.now()
      count = all.flatMap((snapshot) => listEntries(snapshot)).length
      durations.push(performance.now() - start)
    }
    if (count !== expected) {
      fail('list', new Error(`listed ${count} entries, expected ${expected}`))
    } else {
      console.log(`list (${count} entries): ${stat(durations)}`)
    }
  }

  for (const [id, snapshot] of snapshots) {
    const probe = matchEndpoints(snapshot, 'user_id')
    if (probe.length === 0) {
      fail(`show ${id}`, new Error('no matches for the probe query "user_id"'))
      continue
    }
    const durations = []
    let lastText = ''
    for (let run = 0; run < OFFLINE_RUNS; run++) {
      const start = performance.now()
      const matches = matchEndpoints(snapshot, 'user_id')
      lastText = formatShow(matches, snapshot.shared)
      durations.push(performance.now() - start)
    }
    if (lastText === '') {
      fail(`show ${id}`, new Error('formatShow produced no text'))
    } else {
      console.log(`show "${id}" query user_id (${probe.length} endpoints matched): ${stat(durations)}`)
    }
  }

  for (const [id, snapshot] of snapshots) {
    const probe = matchEndpoints(snapshot, 'status')
    if (probe.length === 0 || !probe.some((match) => match.hits.length > 0)) {
      fail(`search ${id}`, new Error('no field hits for the probe query "status"'))
      continue
    }
    const durations = []
    let lastText = ''
    for (let run = 0; run < OFFLINE_RUNS; run++) {
      const start = performance.now()
      const matches = matchEndpoints(snapshot, 'status')
      lastText = formatSearch(matches)
      durations.push(performance.now() - start)
    }
    if (lastText === '') {
      fail(`search ${id}`, new Error('formatSearch produced no text'))
    } else {
      console.log(`search "${id}" query status (${probe.length} endpoints matched): ${stat(durations)}`)
    }
  }
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
