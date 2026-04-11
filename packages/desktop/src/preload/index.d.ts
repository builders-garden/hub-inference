declare global {
  interface Window {
    hubAPI: {
      register: (apiBase: string, email: string, name: string, password: string, inviteCode: string) => Promise<any>
      login: (apiBase: string, email: string, password: string) => Promise<any>
      getModels: () => Promise<string[]>
      getQuota: () => Promise<{ remaining: number; used: number }>
      infer: (model: string, history: { role: string; content: string }[]) => Promise<void>
      onToken: (cb: (token: string) => void) => void
      onInferDone: (cb: (tokensUsed: number) => void) => void
      getApiEndpoint: () => Promise<string>
      getSession: () => Promise<{ loggedIn: boolean; apiBase: string } | null>
    }
  }
}

export {}