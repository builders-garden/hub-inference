import { contextBridge, ipcRenderer } from 'electron'

export interface InferStats {
  tokensUsed: number
  ttft: number
  totalTime: number
  tps: number
  tokenCount: number
}

contextBridge.exposeInMainWorld('hubAPI', {
  // Onboarding
  register: (apiBase: string, email: string, name: string, password: string, inviteCode: string): Promise<any> =>
    ipcRenderer.invoke('register', apiBase, email, name, password, inviteCode),
  login: (apiBase: string, email: string, password: string): Promise<any> =>
    ipcRenderer.invoke('login', apiBase, email, password),

  // Session
  getModels: (): Promise<{ name: string; type: 'llm' | 'whisper' }[]> =>
    ipcRenderer.invoke('get-models'),
  getQuota: (): Promise<{ remaining: number; used: number }> => ipcRenderer.invoke('get-quota'),

  // Inference
  infer: (model: string, history: { role: string; content: string }[]): Promise<void> =>
    ipcRenderer.invoke('infer', model, history),
  onToken: (cb: (token: string) => void): void => {
    ipcRenderer.on('token', (_event, token) => cb(token))
  },
  onInferDone: (cb: (stats: InferStats) => void): void => {
    ipcRenderer.on('infer-done', (_event, stats) => cb(stats))
  },

  // Transcription
  transcribe: (model: string, audioBase64: string): Promise<{ text: string; tokensUsed: number }> =>
    ipcRenderer.invoke('transcribe', model, audioBase64),

  // Local API
  getApiEndpoint: (): Promise<string> => ipcRenderer.invoke('get-api-endpoint'),

  // State
  getSession: (): Promise<{ loggedIn: boolean; apiBase: string } | null> =>
    ipcRenderer.invoke('get-session'),
})
