export class HubClient {
  apiBase: string = ''
  token: string = ''

  configure(payload: { api: string; code: string }) {
    this.apiBase = payload.api
  }

  setToken(token: string) {
    this.token = token
  }

  authHeaders() {
    return { authorization: `Bearer ${this.token}` }
  }

  async register(email: string, name: string, password: string, inviteCode: string) {
    const res = await fetch(`${this.apiBase}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name, password, inviteCode })
    })
    if (!res.ok) {
      const err = await res.json()
      throw new Error(err.error || `Registration failed: ${res.status}`)
    }
    const data = await res.json()
    this.token = data.token
    return data
  }

  async login(email: string, password: string) {
    const res = await fetch(`${this.apiBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    })
    if (!res.ok) throw new Error('Invalid credentials')
    const data = await res.json()
    this.token = data.token
    return data
  }

  async getModels() {
    const res = await fetch(`${this.apiBase}/models`, {
      headers: this.authHeaders()
    })
    if (!res.ok) throw new Error('Failed to fetch models')
    return res.json()
  }

  async getQuota() {
    const res = await fetch(`${this.apiBase}/quota`, {
      headers: this.authHeaders()
    })
    if (!res.ok) throw new Error('Failed to fetch quota')
    return res.json()
  }

  async reportUsage(id: string, modelId: string, tokensUsed: number) {
    const res = await fetch(`${this.apiBase}/usage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...this.authHeaders() },
      body: JSON.stringify({ id, modelId, tokensUsed })
    })
    return res.ok
  }
}
