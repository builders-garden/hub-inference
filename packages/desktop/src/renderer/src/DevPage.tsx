import { useEffect, useState } from 'react'

type ModelInfo = { name: string; type: 'llm' | 'whisper' }

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <button
      onClick={copy}
      className="px-2 py-0.5 rounded text-[10px] bg-zinc-700/50 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 transition-colors"
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  return (
    <div className="relative group">
      <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
        <CopyButton text={code} />
      </div>
      {lang && (
        <span className="absolute top-2 left-3 text-[10px] text-zinc-600 uppercase tracking-wider">{lang}</span>
      )}
      <pre className="bg-zinc-900 border border-zinc-800 rounded-lg p-4 pt-7 overflow-x-auto text-xs leading-relaxed text-zinc-300">
        <code>{code}</code>
      </pre>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-zinc-200">{title}</h2>
      {children}
    </section>
  )
}

export function DevPage(): React.JSX.Element {
  const [endpoint, setEndpoint] = useState('')
  const [models, setModels] = useState<ModelInfo[]>([])
  const [quota, setQuota] = useState({ remaining: 0, used: 0 })
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    window.hubAPI.getApiEndpoint().then(setEndpoint)
    window.hubAPI.getModels().then(setModels)
    window.hubAPI.getQuota().then(setQuota)
  }, [])

  const llmModels = models.filter(m => m.type === 'llm')
  const whisperModels = models.filter(m => m.type === 'whisper')
  const firstModel = llmModels[0]?.name || 'llama-3.2-1b'
  const baseUrl = `${endpoint}/v1`

  const testApi = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await fetch(`${baseUrl}/models`)
      const data = await res.json()
      if (data.data && data.data.length > 0) {
        setTestResult({ ok: true, message: `Connected — ${data.data.length} model(s) available` })
      } else {
        setTestResult({ ok: false, message: 'Connected but no models found' })
      }
    } catch (e: any) {
      setTestResult({ ok: false, message: `Failed: ${e.message}` })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-2xl mx-auto px-6 py-8 space-y-8">
        {/* Hero */}
        <div>
          <h1 className="text-xl font-bold text-zinc-100">API & Integrations</h1>
          <p className="text-sm text-zinc-500 mt-1">
            Hub Inference exposes an OpenAI-compatible API on your machine. Any tool that works with OpenAI can connect to your local models — no API key needed.
          </p>
        </div>

        {/* Endpoint */}
        <Section title="Endpoint">
          <div className="flex items-center gap-3 bg-zinc-900 border border-zinc-800 rounded-lg px-4 py-3">
            <code className="text-sm text-indigo-400 flex-1 font-mono">{baseUrl}</code>
            <CopyButton text={baseUrl} />
            <button
              onClick={testApi}
              disabled={testing}
              className="px-3 py-1 rounded-lg text-xs bg-indigo-600 hover:bg-indigo-500 text-white transition-colors disabled:opacity-50"
            >
              {testing ? 'Testing...' : 'Test'}
            </button>
          </div>
          {testResult && (
            <p className={`text-xs ${testResult.ok ? 'text-emerald-400' : 'text-red-400'}`}>
              {testResult.message}
            </p>
          )}
        </Section>

        {/* Available models */}
        <Section title="Available models">
          <div className="grid gap-2">
            {llmModels.map(m => (
              <div key={m.name} className="flex items-center gap-3 bg-zinc-900 border border-zinc-800 rounded-lg px-4 py-3">
                <div className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="text-sm font-mono text-zinc-200">{m.name}</span>
                <span className="text-[10px] text-zinc-600 bg-zinc-800 px-2 py-0.5 rounded">LLM</span>
              </div>
            ))}
            {whisperModels.map(m => (
              <div key={m.name} className="flex items-center gap-3 bg-zinc-900 border border-zinc-800 rounded-lg px-4 py-3">
                <div className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="text-sm font-mono text-zinc-200">{m.name}</span>
                <span className="text-[10px] text-zinc-600 bg-zinc-800 px-2 py-0.5 rounded">Speech-to-text</span>
                <span className="text-[10px] text-zinc-600">(local only)</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-zinc-600">
            Quota: {quota.remaining.toLocaleString()} tokens remaining / {(quota.remaining + quota.used).toLocaleString()} total
          </p>
        </Section>

        {/* How it works */}
        <Section title="How it works">
          <div className="text-sm text-zinc-400 space-y-2">
            <p>
              When this app is running, a local HTTP server starts on <code className="text-indigo-400">localhost:11434</code>. It accepts OpenAI-compatible requests and routes them to GPU providers over P2P.
            </p>
            <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-4 font-mono text-xs text-zinc-500 leading-loose">
              <span className="text-zinc-300">Your app/tool</span>
              {' → '}
              <span className="text-indigo-400">localhost:11434</span>
              {' → '}
              <span className="text-zinc-300">Electron (local proxy)</span>
              {' → '}
              <span className="text-amber-400">Hyperswarm P2P</span>
              {' → '}
              <span className="text-emerald-400">GPU Provider</span>
            </div>
            <p>
              No data leaves your local network. Inference happens on the hub's GPU machines, connected directly via P2P — no cloud, no external servers.
            </p>
          </div>
        </Section>

        {/* Supported endpoints */}
        <Section title="Supported endpoints">
          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-3 bg-zinc-900 border border-zinc-800 rounded-lg px-4 py-2.5">
              <span className="text-[10px] font-mono bg-emerald-600/20 text-emerald-400 px-2 py-0.5 rounded">GET</span>
              <code className="text-zinc-300 font-mono text-xs">/v1/models</code>
              <span className="text-zinc-600 text-xs ml-auto">List available models</span>
            </div>
            <div className="flex items-center gap-3 bg-zinc-900 border border-zinc-800 rounded-lg px-4 py-2.5">
              <span className="text-[10px] font-mono bg-indigo-600/20 text-indigo-400 px-2 py-0.5 rounded">POST</span>
              <code className="text-zinc-300 font-mono text-xs">/v1/chat/completions</code>
              <span className="text-zinc-600 text-xs ml-auto">Chat completion (streaming supported)</span>
            </div>
          </div>
        </Section>

        {/* Quick start examples */}
        <Section title="Quick start">
          <div className="space-y-4">
            <div>
              <p className="text-xs text-zinc-500 mb-2">List models</p>
              <CodeBlock lang="bash" code={`curl ${baseUrl}/models`} />
            </div>
            <div>
              <p className="text-xs text-zinc-500 mb-2">Chat completion</p>
              <CodeBlock lang="bash" code={`curl ${baseUrl}/chat/completions \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${firstModel}",
    "messages": [
      {"role": "user", "content": "Hello!"}
    ]
  }'`} />
            </div>
            <div>
              <p className="text-xs text-zinc-500 mb-2">Streaming</p>
              <CodeBlock lang="bash" code={`curl ${baseUrl}/chat/completions \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${firstModel}",
    "messages": [
      {"role": "user", "content": "Hello!"}
    ],
    "stream": true
  }'`} />
            </div>
          </div>
        </Section>

        {/* SDK examples */}
        <Section title="Use from code">
          <div className="space-y-4">
            <div>
              <p className="text-xs text-zinc-500 mb-2">Python (OpenAI SDK)</p>
              <CodeBlock lang="python" code={`from openai import OpenAI

client = OpenAI(
    base_url="${baseUrl}",
    api_key="not-needed"  # no auth required
)

response = client.chat.completions.create(
    model="${firstModel}",
    messages=[{"role": "user", "content": "Hello!"}]
)
print(response.choices[0].message.content)`} />
            </div>
            <div>
              <p className="text-xs text-zinc-500 mb-2">Node.js (OpenAI SDK)</p>
              <CodeBlock lang="javascript" code={`import OpenAI from 'openai'

const client = new OpenAI({
  baseURL: '${baseUrl}',
  apiKey: 'not-needed'
})

const response = await client.chat.completions.create({
  model: '${firstModel}',
  messages: [{ role: 'user', content: 'Hello!' }]
})
console.log(response.choices[0].message.content)`} />
            </div>
          </div>
        </Section>

        {/* Tool integrations */}
        <Section title="Connect your tools">
          <div className="space-y-4">
            <div>
              <p className="text-xs text-zinc-500 mb-2">VS Code Continue — add to <code className="text-indigo-400">~/.continue/config.yaml</code></p>
              <CodeBlock lang="yaml" code={`models:
  - model: ${firstModel}
    title: Hub Inference
    provider: openai
    apiBase: ${baseUrl}
    apiKey: not-needed`} />
            </div>
            <div>
              <p className="text-xs text-zinc-500 mb-2">LangChain (Python)</p>
              <CodeBlock lang="python" code={`from langchain_openai import ChatOpenAI

llm = ChatOpenAI(
    base_url="${baseUrl}",
    model="${firstModel}",
    api_key="not-needed"
)
response = llm.invoke("Hello!")`} />
            </div>
            <div>
              <p className="text-xs text-zinc-500 mb-2">Any OpenAI-compatible tool</p>
              <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-4 text-sm text-zinc-400 space-y-1">
                <p>Base URL: <code className="text-indigo-400">{baseUrl}</code></p>
                <p>API Key: <code className="text-zinc-300">not-needed</code> (any string works)</p>
                <p>Model: <code className="text-zinc-300">{firstModel}</code></p>
              </div>
            </div>
          </div>
        </Section>

        <div className="pb-4" />
      </div>
    </div>
  )
}
