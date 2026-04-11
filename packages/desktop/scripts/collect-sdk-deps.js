#!/usr/bin/env node
/**
 * Collects @qvac/sdk and all its transitive dependencies from the workspace
 * root node_modules into a local folder for electron-builder to package.
 *
 * Pass --platform=darwin-arm64 (etc.) to keep only that platform's prebuilds.
 * Defaults to current platform+arch.
 */
import { readFileSync, cpSync, mkdirSync, rmSync, existsSync, readdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { platform, arch } from 'os'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DESKTOP_ROOT = join(__dirname, '..')
const WORKSPACE_ROOT = join(DESKTOP_ROOT, '..', '..')
const WORKSPACE_MODULES = join(WORKSPACE_ROOT, 'node_modules')
const OUTPUT = join(DESKTOP_ROOT, 'sdk-modules')

// Parse --platform flag or use current
const platformArg = process.argv.find(a => a.startsWith('--platform='))
const targetPlatform = platformArg
  ? platformArg.split('=')[1]
  : `${platform()}-${arch()}`

console.log(`Target platform: ${targetPlatform}`)

function getDeps(pkgName, seen = new Set()) {
  if (seen.has(pkgName)) return seen
  seen.add(pkgName)

  const pkgJsonPath = join(WORKSPACE_MODULES, pkgName, 'package.json')
  try {
    const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8'))
    for (const dep of Object.keys(pkg.dependencies || {})) {
      getDeps(dep, seen)
    }
  } catch {
    // optional or platform-specific dep, skip
  }
  return seen
}

console.log('Collecting @qvac/sdk dependencies...')
const allDeps = getDeps('@qvac/sdk')
console.log(`Found ${allDeps.size} packages`)

// Clean output
if (existsSync(OUTPUT)) rmSync(OUTPUT, { recursive: true })
mkdirSync(OUTPUT, { recursive: true })

let copied = 0
for (const dep of allDeps) {
  const src = join(WORKSPACE_MODULES, dep)
  const dest = join(OUTPUT, 'node_modules', dep)
  if (existsSync(src)) {
    mkdirSync(dirname(dest), { recursive: true })
    cpSync(src, dest, { recursive: true })
    copied++
  }
}

// Strip prebuilds for other platforms to reduce size
let stripped = 0
function stripPrebuilds(dir) {
  const prebuildsDir = join(dir, 'prebuilds')
  if (!existsSync(prebuildsDir)) return

  for (const entry of readdirSync(prebuildsDir)) {
    if (entry !== targetPlatform) {
      rmSync(join(prebuildsDir, entry), { recursive: true })
      stripped++
    }
  }
}

// Walk all packages looking for prebuilds/
const outputModules = join(OUTPUT, 'node_modules')
function walkPackages(dir) {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (entry.startsWith('@')) {
      // Scoped package — go one level deeper
      for (const sub of readdirSync(full)) {
        stripPrebuilds(join(full, sub))
      }
    } else {
      stripPrebuilds(full)
    }
  }
}
walkPackages(outputModules)

console.log(`Copied ${copied} packages, stripped ${stripped} non-${targetPlatform} prebuild dirs`)

// Final size check
import { execSync } from 'child_process'
const size = execSync(`du -sh ${OUTPUT}`).toString().trim().split('\t')[0]
console.log(`Total size: ${size}`)
