import { createServer } from 'node:http'
import type { InferenceManager } from './inference'
import type { QuotaManager } from './quota'
import type { HubClient } from './hub-client'
import { randomUUID } from 'node:crypto'

export function createLocalApiServer(
  inference: InferenceManager,
  quota: QuotaManager,
  hubClient: HubClient,
  port = 11434
) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://localhost:${port}`)

    // CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    try {
      if (req.method === 'GET' && url.pathname === '/v1/models') {
        return handleListModels(res, inference)
      }
      if (req.method === 'POST' && url.pathname === '/v1/chat/completions') {
        return await handleChatCompletions(req, res, inference, quota, hubClient)
      }
      if (req.method === 'POST' && url.pathname === '/v1/embeddings') {
        res.writeHead(501, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify({ error: { message: 'Embeddings not yet supported', type: 'not_implemented' } }))
      }
      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'Not found', type: 'not_found' } }))
    } catch (err: any) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: err.message, type: 'server_error' } }))
    }
  })

  server.listen(port, '127.0.0.1', () => {
    console.log(`Local API server listening on http://127.0.0.1:${port}`)
  })

  return server
}

function handleListModels(res: any, inference: InferenceManager) {
  const models = inference.getAvailableModelNames().map(name => ({
    id: name,
    object: 'model',
    created: Math.floor(Date.now() / 1000),
    owned_by: 'hub'
  }))
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ object: 'list', data: models }))
}

async function handleChatCompletions(
  req: any, res: any,
  inference: InferenceManager,
  quota: QuotaManager,
  hubClient: HubClient
) {
  const body = await readBody(req)
  let parsed: any
  try {
    parsed = JSON.parse(body)
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify({ error: { message: 'Invalid JSON', type: 'invalid_request' } }))
  }
  const { model, messages, stream } = parsed

  if (!inference.getAvailableModelNames().includes(model)) {
    res.writeHead(404, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify({ error: { message: `Model "${model}" not found`, type: 'not_found' } }))
  }

  if (!quota.hasSufficientQuota()) {
    res.writeHead(429, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify({ error: { message: 'Quota depleted', type: 'quota_exceeded' } }))
  }

  const requestId = randomUUID()

  if (stream) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    })

    const { tokensUsed } = await inference.complete(model, messages, (token) => {
      const chunk = {
        id: requestId,
        object: 'chat.completion.chunk',
        model,
        choices: [{ index: 0, delta: { content: token }, finish_reason: null }]
      }
      res.write(`data: ${JSON.stringify(chunk)}\n\n`)
    })

    const done = {
      id: requestId,
      object: 'chat.completion.chunk',
      model,
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }]
    }
    res.write(`data: ${JSON.stringify(done)}\n\n`)
    res.write('data: [DONE]\n\n')
    res.end()

    reportUsage(requestId, model, tokensUsed, quota, hubClient)
  } else {
    let fullContent = ''
    const { tokensUsed } = await inference.complete(model, messages, (token) => {
      fullContent += token
    })

    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id: requestId,
      object: 'chat.completion',
      model,
      choices: [{
        index: 0,
        message: { role: 'assistant', content: fullContent },
        finish_reason: 'stop'
      }],
      usage: { prompt_tokens: 0, completion_tokens: tokensUsed, total_tokens: tokensUsed }
    }))

    reportUsage(requestId, model, tokensUsed, quota, hubClient)
  }
}

function reportUsage(
  id: string, modelId: string, tokensUsed: number,
  quota: QuotaManager, hubClient: HubClient
) {
  quota.recordLocal(tokensUsed)
  hubClient.reportUsage(id, modelId, tokensUsed).catch(() => {
    quota.queueUsageReport({ id, modelId, tokensUsed })
  })
}

function readBody(req: any): Promise<string> {
  return new Promise((resolve) => {
    let body = ''
    req.on('data', (chunk: Buffer) => { body += chunk.toString() })
    req.on('end', () => resolve(body))
  })
}
