import { useEffect, useRef, useState, useCallback } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { DevPage } from './DevPage'

interface InferStats {
  tokensUsed: number
  ttft: number
  totalTime: number
  tps: number
  tokenCount: number
}

type Message = {
  role: 'user' | 'assistant'
  content: string
  timestamp?: number
  stats?: InferStats
}

type Conversation = {
  id: string
  title: string
  messages: Message[]
  createdAt: number
  updatedAt: number
}

type ModelInfo = { name: string; type: 'llm' | 'whisper' }

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

function getConversations(): Conversation[] {
  try {
    const saved = localStorage.getItem('hub-conversations')
    return saved ? JSON.parse(saved) : []
  } catch { return [] }
}

function saveConversations(convos: Conversation[]) {
  localStorage.setItem('hub-conversations', JSON.stringify(convos))
}

function deriveTitle(messages: Message[]): string {
  const first = messages.find(m => m.role === 'user')
  if (!first) return 'New chat'
  const text = first.content.trim()
  return text.length > 40 ? text.slice(0, 40) + '...' : text
}

function formatTime(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

function formatDate(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const diff = now.getTime() - d.getTime()
  if (diff < 86400000 && d.getDate() === now.getDate()) return 'Today'
  if (diff < 172800000) return 'Yesterday'
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

function MessageTimestamp({ ts }: { ts?: number }) {
  if (!ts) return null
  const d = new Date(ts)
  return (
    <span className="text-[10px] text-zinc-600 mt-1">
      {d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
    </span>
  )
}

function TypingIndicator() {
  return (
    <div className="flex gap-1 py-1 px-1">
      <span className="w-1.5 h-1.5 rounded-full bg-zinc-500 animate-bounce" style={{ animationDelay: '0ms' }} />
      <span className="w-1.5 h-1.5 rounded-full bg-zinc-500 animate-bounce" style={{ animationDelay: '150ms' }} />
      <span className="w-1.5 h-1.5 rounded-full bg-zinc-500 animate-bounce" style={{ animationDelay: '300ms' }} />
    </div>
  )
}

function StatsBar({ stats }: { stats: InferStats }) {
  return (
    <div className="flex gap-3 mt-1 text-[10px] text-zinc-600">
      <span>TTFT {formatTime(stats.ttft)}</span>
      <span>{stats.tps} tok/s</span>
      <span>{formatTime(stats.totalTime)} total</span>
      <span>{stats.tokenCount} tokens</span>
    </div>
  )
}

export function Chat(): React.JSX.Element {
  const [models, setModels] = useState<ModelInfo[]>([])
  const [selectedModel, setSelectedModel] = useState('')
  const [whisperModel, setWhisperModel] = useState('')
  const [quota, setQuota] = useState({ remaining: 0, used: 0 })
  const [conversations, setConversations] = useState<Conversation[]>(getConversations)
  const [activeId, setActiveId] = useState<string | null>(() => {
    const convos = getConversations()
    return convos.length > 0 ? convos[0].id : null
  })
  const [messages, setMessages] = useState<Message[]>(() => {
    const convos = getConversations()
    if (convos.length > 0) return convos[0].messages
    return []
  })
  const [input, setInput] = useState('')
  const [processing, setProcessing] = useState(false)
  const [page, setPage] = useState<'chat' | 'api'>('chat')
  const [apiEndpoint, setApiEndpoint] = useState('')
  const [copied, setCopied] = useState(false)
  const [recording, setRecording] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const bottomRef = useRef<HTMLDivElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])

  useEffect(() => {
    window.hubAPI.getModels().then((m) => {
      setModels(m)
      const llmModels = m.filter(x => x.type === 'llm')
      const whisperModels = m.filter(x => x.type === 'whisper')
      if (llmModels.length > 0) setSelectedModel(llmModels[0].name)
      if (whisperModels.length > 0) setWhisperModel(whisperModels[0].name)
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

    window.hubAPI.onInferDone((stats: InferStats) => {
      setProcessing(false)
      setMessages(prev => {
        const updated = [...prev]
        updated[updated.length - 1] = {
          ...updated[updated.length - 1],
          stats,
        }
        return updated
      })
      setQuota(prev => ({
        remaining: Math.max(0, prev.remaining - stats.tokensUsed),
        used: prev.used + stats.tokensUsed
      }))
    })
  }, [])

  // Persist active conversation
  useEffect(() => {
    if (!processing && activeId) {
      setConversations(prev => {
        const updated = prev.map(c =>
          c.id === activeId
            ? { ...c, messages, title: deriveTitle(messages), updatedAt: Date.now() }
            : c
        )
        saveConversations(updated)
        return updated
      })
    }
  }, [messages, processing, activeId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const newChat = () => {
    const id = generateId()
    const convo: Conversation = { id, title: 'New chat', messages: [], createdAt: Date.now(), updatedAt: Date.now() }
    setConversations(prev => {
      const updated = [convo, ...prev]
      saveConversations(updated)
      return updated
    })
    setActiveId(id)
    setMessages([])
  }

  const switchChat = (id: string) => {
    const convo = conversations.find(c => c.id === id)
    if (convo) {
      setActiveId(id)
      setMessages(convo.messages)
    }
  }

  const deleteChat = (id: string) => {
    setConversations(prev => {
      const updated = prev.filter(c => c.id !== id)
      saveConversations(updated)
      // If deleting active chat, switch to first remaining or clear
      if (id === activeId) {
        if (updated.length > 0) {
          setActiveId(updated[0].id)
          setMessages(updated[0].messages)
        } else {
          setActiveId(null)
          setMessages([])
        }
      }
      return updated
    })
  }

  const handleSend = () => {
    if (!input.trim() || processing || !selectedModel) return
    if (quota.remaining <= 0) return

    // Auto-create a conversation if none active
    let currentId = activeId
    if (!currentId) {
      const id = generateId()
      const convo: Conversation = { id, title: 'New chat', messages: [], createdAt: Date.now(), updatedAt: Date.now() }
      setConversations(prev => {
        const updated = [convo, ...prev]
        saveConversations(updated)
        return updated
      })
      setActiveId(id)
      currentId = id
    }

    const userMsg: Message = { role: 'user', content: input, timestamp: Date.now() }
    const nextMessages = [...messages, userMsg]
    setMessages([...nextMessages, { role: 'assistant', content: '', timestamp: Date.now() }])
    setInput('')
    setProcessing(true)

    window.hubAPI.infer(selectedModel, nextMessages.map(m => ({ role: m.role, content: m.content })))
  }

  const startRecording = useCallback(async () => {
    if (!whisperModel || mediaRecorderRef.current) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
      audioChunksRef.current = []

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data)
      }

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop())
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' })

        const audioCtx = new AudioContext({ sampleRate: 16000 })
        const arrayBuffer = await blob.arrayBuffer()
        const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer)
        const float32 = audioBuffer.getChannelData(0)
        const s16 = new Int16Array(float32.length)
        for (let i = 0; i < float32.length; i++) {
          s16[i] = Math.max(-32768, Math.min(32767, Math.round(float32[i] * 32767)))
        }
        const bytes = new Uint8Array(s16.buffer)
        let binary = ''
        const chunkSize = 8192
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
        }
        const base64 = btoa(binary)
        audioCtx.close()

        setTranscribing(true)
        try {
          const { text, tokensUsed } = await window.hubAPI.transcribe(whisperModel, base64)
          if (text.trim()) {
            setInput(prev => prev ? prev + ' ' + text.trim() : text.trim())
          }
          setQuota(prev => ({
            remaining: Math.max(0, prev.remaining - tokensUsed),
            used: prev.used + tokensUsed
          }))
        } catch (e: any) {
          console.error('Transcription failed:', e)
        } finally {
          setTranscribing(false)
        }
      }

      mediaRecorder.start(250)
      mediaRecorderRef.current = mediaRecorder
      setRecording(true)
    } catch (e) {
      console.error('[mic] Microphone access denied:', e)
    }
  }, [whisperModel])

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
      mediaRecorderRef.current = null
      setRecording(false)
    }
  }, [])

  const copyEndpoint = () => {
    navigator.clipboard.writeText(apiEndpoint)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const quotaDepleted = quota.remaining <= 0
  const llmModels = models.filter(m => m.type === 'llm')
  const hasWhisper = !!whisperModel
  const quotaPercent = quota.remaining + quota.used > 0
    ? (quota.remaining / (quota.remaining + quota.used)) * 100
    : 0

  // Group conversations by date
  const grouped: { label: string; convos: Conversation[] }[] = []
  const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt)
  for (const c of sorted) {
    const label = formatDate(c.updatedAt)
    const group = grouped.find(g => g.label === label)
    if (group) group.convos.push(c)
    else grouped.push({ label, convos: [c] })
  }

  return (
    <div className="h-screen flex bg-zinc-950 text-zinc-100">
      {/* Sidebar */}
      {sidebarOpen && (
        <aside className="w-64 flex-shrink-0 border-r border-zinc-800/60 flex flex-col bg-zinc-950">
          <div className="p-3 pt-10" style={{ WebkitAppRegion: 'drag' } as any}>
            <button
              onClick={newChat}
              className="w-full flex items-center gap-2 rounded-lg bg-zinc-800/60 hover:bg-zinc-800 px-3 py-2.5 text-sm text-zinc-300 transition-colors"
              style={{ WebkitAppRegion: 'no-drag' } as any}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              New chat
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto px-2 pb-3 space-y-4">
            {grouped.map(group => (
              <div key={group.label}>
                <p className="text-[10px] uppercase tracking-wider text-zinc-600 px-2 mb-1">{group.label}</p>
                {group.convos.map(c => (
                  <button
                    key={c.id}
                    onClick={() => switchChat(c.id)}
                    className={`w-full text-left rounded-lg px-3 py-2 text-sm truncate transition-colors group flex items-center ${
                      c.id === activeId
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200'
                    }`}
                  >
                    <span className="truncate flex-1">{c.title}</span>
                    <span
                      onClick={(e) => { e.stopPropagation(); deleteChat(c.id) }}
                      className="ml-1 opacity-0 group-hover:opacity-100 text-zinc-600 hover:text-red-400 transition-all cursor-pointer"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                      </svg>
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
          {/* API tab */}
          <div className="px-2 pb-2">
            <button
              onClick={() => setPage(page === 'api' ? 'chat' : 'api')}
              className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
                page === 'api'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200'
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />
              </svg>
              API & Integrations
            </button>
          </div>
          {/* Quota in sidebar footer */}
          <div className="p-3 border-t border-zinc-800/40">
            <div className="flex items-center gap-2 mb-1">
              <div className="flex-1 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${quotaPercent > 20 ? 'bg-indigo-500' : 'bg-red-500'}`}
                  style={{ width: `${quotaPercent}%` }}
                />
              </div>
            </div>
            <p className="text-[10px] text-zinc-600">{quota.remaining.toLocaleString()} tokens remaining</p>
          </div>
        </aside>
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header
          className="flex items-center gap-3 px-4 py-3 border-b border-zinc-800/60"
          style={{ WebkitAppRegion: 'drag' } as any}
        >
          {!sidebarOpen && <div className="w-16" />}
          <button
            onClick={() => setSidebarOpen(p => !p)}
            className="text-zinc-500 hover:text-zinc-300 transition-colors"
            style={{ WebkitAppRegion: 'no-drag' } as any}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
            </svg>
          </button>
          <h1 className="text-sm font-medium text-zinc-300">
            {page === 'api' ? 'API & Integrations' : (activeId ? deriveTitle(messages) || 'New chat' : 'Hub Inference')}
          </h1>
          {page === 'chat' && (
            <div className="ml-auto flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as any}>
              <select
                value={selectedModel}
                onChange={e => setSelectedModel(e.target.value)}
                className="rounded-lg bg-zinc-800/80 px-3 py-1.5 text-xs outline-none cursor-pointer"
              >
                {llmModels.map(m => (
                  <option key={m.name} value={m.name}>{m.name}</option>
                ))}
              </select>
            </div>
          )}
        </header>

        {page === 'api' ? (
          <DevPage />
        ) : (
        <>
        {/* Messages */}
        <main className="flex-1 overflow-y-auto px-6 py-6 space-y-4">
          {messages.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center h-full gap-4">
              <div className="w-14 h-14 rounded-2xl bg-indigo-600/20 flex items-center justify-center">
                <svg className="w-7 h-7 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 0 1-2.555-.337A5.972 5.972 0 0 1 5.41 20.97a5.969 5.969 0 0 1-.474-.065 4.48 4.48 0 0 0 .978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25Z" />
                </svg>
              </div>
              <p className="text-zinc-500 text-sm">Start a conversation{hasWhisper ? ' — type or hold the mic' : ''}</p>
              <div className="flex flex-wrap gap-2 justify-center max-w-md">
                {['Explain quantum computing', 'Write a haiku about code', 'What is P2P networking?'].map(s => (
                  <button
                    key={s}
                    onClick={() => setInput(s)}
                    className="text-xs px-3 py-1.5 rounded-lg bg-zinc-800/60 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div className="w-7 h-7 rounded-full bg-indigo-600/20 flex-shrink-0 flex items-center justify-center mt-1">
                  <span className="text-xs text-indigo-400 font-medium">AI</span>
                </div>
              )}
              <div className={`max-w-[75%] flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white rounded-br-md'
                      : 'bg-zinc-800/80 text-zinc-100 rounded-bl-md'
                  }`}
                >
                  {msg.role === 'assistant' ? (
                    msg.content ? (
                      <div className="prose prose-invert prose-sm max-w-none prose-pre:bg-zinc-900 prose-pre:border prose-pre:border-zinc-700 prose-code:text-indigo-300 prose-code:before:content-none prose-code:after:content-none">
                        <Markdown remarkPlugins={[remarkGfm]}>{msg.content}</Markdown>
                      </div>
                    ) : (
                      processing && i === messages.length - 1 ? <TypingIndicator /> : ''
                    )
                  ) : (
                    msg.content
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <MessageTimestamp ts={msg.timestamp} />
                  {msg.role === 'assistant' && msg.stats && <StatsBar stats={msg.stats} />}
                </div>
              </div>
              {msg.role === 'user' && (
                <div className="w-7 h-7 rounded-full bg-zinc-700 flex-shrink-0 flex items-center justify-center mt-1">
                  <span className="text-xs text-zinc-300 font-medium">U</span>
                </div>
              )}
            </div>
          ))}
          <div ref={bottomRef} />
        </main>

        {/* Input area */}
        <div className="px-6 py-4 border-t border-zinc-800/60">
          {quotaDepleted && (
            <p className="text-red-400 text-xs mb-2">Quota depleted — contact hub admin</p>
          )}
          {transcribing && (
            <div className="flex items-center gap-2 text-indigo-400 text-xs mb-2">
              <TypingIndicator />
              <span>Transcribing...</span>
            </div>
          )}
          <div className="flex gap-2 items-end">
            <textarea
              className="flex-1 resize-none rounded-xl bg-zinc-800/80 px-4 py-3 text-sm outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/40 transition-shadow"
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
            {hasWhisper && (
              <button
                onMouseDown={startRecording}
                onMouseUp={stopRecording}
                onMouseLeave={stopRecording}
                disabled={quotaDepleted || transcribing}
                className={`rounded-xl w-11 h-11 flex items-center justify-center text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                  recording
                    ? 'bg-red-600 text-white scale-110 shadow-lg shadow-red-600/30'
                    : 'bg-zinc-800/80 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200'
                }`}
                title={`Hold to record (${whisperModel})`}
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
                </svg>
              </button>
            )}
            <button
              onClick={handleSend}
              disabled={processing || quotaDepleted || !input.trim()}
              className="rounded-xl w-11 h-11 flex items-center justify-center bg-indigo-600 text-white hover:bg-indigo-500 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" />
              </svg>
            </button>
          </div>
        </div>

        </>
        )}
      </div>
    </div>
  )
}
