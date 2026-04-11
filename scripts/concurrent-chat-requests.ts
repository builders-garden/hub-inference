/**
 * Concurrent OpenAI-style chat requests against the desktop local API.
 *
 * From repo root:
 *   yarn bench:local-api
 *
 * Env:
 *   BASE_URL   default http://127.0.0.1:11434
 *   MODEL      default llama-3.2-1b
 *   KEEP_RESPONSES=1  write JSON bodies under packages/desktop/benchmark-responses/<label>/
 */
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(scriptDir, '..')
const defaultSaveRoot = join(repoRoot, 'packages', 'desktop', 'benchmark-responses')

const baseUrl = process.env.BASE_URL ?? 'http://127.0.0.1:11434'
const model = process.env.MODEL ?? 'llama-3.2-1b'
const keepResponses = process.env.KEEP_RESPONSES === '1'
const endpoint = `${baseUrl.replace(/\/$/, '')}/v1/chat/completions`

type ChatCompletion = {
  choices?: Array<{ message?: { content?: string } }>
  error?: { message?: string }
}

async function oneRequest(
  label: string,
  index: number
): Promise<ChatCompletion> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: `${label} #${index}` }],
      stream: false
    })
  })
  const text = await res.text()
  let body: ChatCompletion
  try {
    body = JSON.parse(text) as ChatCompletion
  } catch {
    throw new Error(`HTTP ${res.status}, non-JSON: ${text.slice(0, 200)}`)
  }
  if (!res.ok) {
    const msg = body.error?.message ?? text.slice(0, 200)
    throw new Error(`HTTP ${res.status}: ${msg}`)
  }
  return body
}

function printSample(body: ChatCompletion | undefined): void {
  if (!body) {
    console.log('(no sample — first request did not succeed)')
    return
  }
  const content = body.choices?.[0]?.message?.content
  console.log('--- sample reply (request #1) ---')
  if (content != null && content !== '') {
    console.log(content.length > 800 ? `${content.slice(0, 800)}…` : content)
  } else if (body.error != null) {
    console.log(JSON.stringify(body.error))
  } else {
    console.log(JSON.stringify(body).slice(0, 800))
  }
  console.log('---')
}

async function runBatch(count: number, label: string): Promise<void> {
  console.log('')
  console.log(`=== ${label}: ${count} simultaneous requests ===`)

  const saveDir = join(defaultSaveRoot, label)
  if (keepResponses) {
    await rm(saveDir, { recursive: true, force: true })
    await mkdir(saveDir, { recursive: true })
  }

  const indices = Array.from({ length: count }, (_, i) => i + 1)
  const t0 = performance.now()

  const settled = await Promise.allSettled(indices.map((i) => oneRequest(label, i)))

  const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2)
  const failures = settled.filter((r) => r.status === 'rejected').length

  if (keepResponses) {
    await Promise.all(
      settled.map(async (r, i) => {
        const path = join(saveDir, `resp-${i + 1}.json`)
        if (r.status === 'fulfilled') {
          await writeFile(path, JSON.stringify(r.value, null, 2), 'utf8')
        } else {
          await writeFile(
            path,
            JSON.stringify({ error: String(r.reason) }, null, 2),
            'utf8'
          )
        }
      })
    )
    console.log(`Saved bodies under ${saveDir}/`)
  }

  console.log(`Finished in ${elapsedSec}s (failures: ${failures}/${count})`)

  if (failures < count) {
    const first = settled[0]
    if (first?.status === 'fulfilled') printSample(first.value)
  }

  if (failures > 0) {
    const firstErr = settled.find((r) => r.status === 'rejected')
    if (firstErr?.status === 'rejected') {
      console.log('First error:', firstErr.reason)
    }
  }
}

async function main(): Promise<void> {
  console.log(`Target: ${endpoint}`)
  console.log(`Model:  ${model}`)

  await runBatch(10, 'batch-10')
  await runBatch(100, 'batch-100')

  console.log('')
  console.log('Done.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
