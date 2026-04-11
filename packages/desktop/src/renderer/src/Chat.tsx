import { useEffect, useRef, useState } from 'react'

type Message = { role: 'user' | 'assistant'; content: string }

export function Chat(): React.JSX.Element {
  const [models, setModels] = useState<string[]>([])
  const [selectedModel, setSelectedModel] = useState('')
  const [quota, setQuota] = useState({ remaining: 0, used: 0 })
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [processing, setProcessing] = useState(false)
  const [apiEndpoint, setApiEndpoint] = useState('')
  const [copied, setCopied] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    window.hubAPI.getModels().then((m) => {
      setModels(m)
      if (m.length > 0) setSelectedModel(m[0])
    })
    window.hubAPI.getQuota().then(setQuota)
    window.hubAPI.getApiEndpoint().then(setApiEndpoint)

    window.hubAPI.onToken((token) => {
      setMessages(prev => {
        const updated = [...prev]
        updated[updated.length - 1] = {
          ...updated[updated.length - 1],
          content: updated[updated.length - 1].content + token
        }
        return updated
      })
    })

    window.hubAPI.onInferDone((tokensUsed) => {
      setProcessing(false)
      setQuota(prev => ({
        remaining: Math.max(0, prev.remaining - tokensUsed),
        used: prev.used + tokensUsed
      }))
    })
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = () => {
    if (!input.trim() || processing || !selectedModel) return
    if (quota.remaining <= 0) return

    const userMsg: Message = { role: 'user', content: input }
    const nextMessages = [...messages, userMsg]
    setMessages([...nextMessages, { role: 'assistant', content: '' }])
    setInput('')
    setProcessing(true)

    window.hubAPI.infer(selectedModel, nextMessages)
  }

  const copyEndpoint = () => {
    navigator.clipboard.writeText(apiEndpoint)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const quotaDepleted = quota.remaining <= 0

  return (
    <div className="h-screen flex flex-col bg-zinc-950 text-zinc-100">
      <header className="flex items-center gap-3 px-6 py-4 border-b border-zinc-800">
        <h1 className="text-lg font-semibold">Hub Inference</h1>
        <select
          value={selectedModel}
          onChange={e => setSelectedModel(e.target.value)}
          className="ml-4 rounded-lg bg-zinc-800 px-3 py-1.5 text-sm outline-none"
        >
          {models.map(m => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <span className="ml-auto text-sm text-zinc-500">
          {quota.remaining.toLocaleString()} tokens remaining
        </span>
      </header>

      <main className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
        {messages.length === 0 && (
          <div className="flex-1 flex items-center justify-center h-full text-zinc-600 text-sm">
            Send a message to get started
          </div>
        )}
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-indigo-600 text-white rounded-br-md'
                  : 'bg-zinc-800 text-zinc-100 rounded-bl-md'
              }`}
            >
              {msg.content || (processing && i === messages.length - 1 ? '...' : '')}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </main>

      <div className="px-6 py-4 border-t border-zinc-800">
        {quotaDepleted && (
          <p className="text-red-400 text-sm mb-2">Quota depleted — contact hub admin</p>
        )}
        <div className="flex gap-3">
          <textarea
            className="flex-1 resize-none rounded-xl bg-zinc-800 px-4 py-3 text-sm outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/50"
            rows={1}
            placeholder={quotaDepleted ? 'Quota depleted' : 'Type a message...'}
            value={input}
            disabled={quotaDepleted}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
          />
          <button
            onClick={handleSend}
            disabled={processing || quotaDepleted || !input.trim()}
            className="self-end rounded-xl bg-indigo-600 px-4 py-3 text-sm font-medium text-white hover:bg-indigo-500 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Send
          </button>
        </div>
      </div>

      <div className="px-6 py-2 border-t border-zinc-800 flex items-center gap-2 text-xs text-zinc-500">
        <span>API: {apiEndpoint}</span>
        <button
          onClick={copyEndpoint}
          className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 transition-colors"
        >
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
    </div>
  )
}
