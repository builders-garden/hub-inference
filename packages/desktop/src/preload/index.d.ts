interface InferStats {
  tokensUsed: number
  ttft: number
  totalTime: number
  tps: number
  tokenCount: number
}

declare global {
  interface Window {
    hubAPI: {
      register: (apiBase: string, email: string, name: string, password: string, inviteCode: string) => Promise<any>
      login: (apiBase: string, email: string, password: string) => Promise<any>
      getModels: () => Promise<{ name: string; type: 'llm' | 'whisper' }[]>
      getQuota: () => Promise<{ remaining: number; used: number }>
      infer: (model: string, history: { role: string; content: string }[]) => Promise<void>
      onToken: (cb: (token: string) => void) => void
      onInferDone: (cb: (stats: InferStats) => void) => void
      transcribe: (model: string, audioBase64: string) => Promise<{ text: string; tokensUsed: number }>
      getApiEndpoint: () => Promise<string>
      getSession: () => Promise<{ loggedIn: boolean; apiBase: string } | null>
    }
  }
}

export {}
