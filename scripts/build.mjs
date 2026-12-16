import { chmodSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import esbuild from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = `${root}dist`
const pkg = JSON.parse(readFileSync(`${root}package.json`, 'utf8'))

const common = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
}

await esbuild.build({
  ...common,
  entryPoints: [`${root}src/cli.ts`],
  outfile: `${dist}/cli.mjs`,
  define: { APIPOST_VERSION: JSON.stringify(pkg.version) },
})
chmodSync(`${dist}/cli.mjs`, 0o755)

await esbuild.build({
  ...common,
  entryPoints: [`${root}src/index.ts`],
  outfile: `${dist}/index.mjs`,
})

const require = createRequire(import.meta.url)
const tsc = require.resolve('typescript/bin/tsc')
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], { cwd: root, stdio: 'inherit' })

// tsc emits ./x.js specifiers; the published package ships .mjs, so point the
// declarations at ./x.mjs and give each file the .d.mts extension.
for (const file of readdirSync(dist)) {
  if (!file.endsWith('.d.ts')) continue
  const path = `${dist}/${file}`
  const text = readFileSync(path, 'utf8')
  const rewritten = text.replace(/(['"])(\.[^'"]+)\.js\1/g, '$1$2.mjs$1')
  writeFileSync(path, rewritten)
  renameSync(path, `${dist}/${file.slice(0, -2)}mts`)
}
