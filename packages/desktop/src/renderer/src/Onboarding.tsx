import { useState } from 'react'

interface Props {
  onComplete: () => void
}

export function Onboarding({ onComplete }: Props): React.JSX.Element {
  const [mode, setMode] = useState<'invite' | 'login'>('invite')
  const [inviteCode, setInviteCode] = useState('')
  const [hubAddress, setHubAddress] = useState('http://127.0.0.1:3000')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleInvite = async () => {
    setError('')
    setLoading(true)
    try {
      // Try to decode as JSON or base64url payload (contains api + code)
      let api = hubAddress
      let code = inviteCode
      try {
        const parsed = JSON.parse(inviteCode)
        if (parsed.api && parsed.code) { api = parsed.api; code = parsed.code }
      } catch {
        try {
          const decoded = atob(inviteCode.replace(/-/g, '+').replace(/_/g, '/'))
          const parsed = JSON.parse(decoded)
          if (parsed.api && parsed.code) { api = parsed.api; code = parsed.code }
        } catch {}
      }
      await window.hubAPI.register(api, email, name, password, code)
      onComplete()
    } catch (e: any) {
      setError(e.message || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  const handleLogin = async () => {
    setError('')
    setLoading(true)
    try {
      await window.hubAPI.login(hubAddress, email, password)
      onComplete()
    } catch (e: any) {
      setError(e.message || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="h-screen flex items-center justify-center bg-zinc-950 text-zinc-100">
      <div className="w-full max-w-sm space-y-6 px-6">
        <h1 className="text-2xl font-bold text-center">Welcome to Hub</h1>

        <div className="flex gap-2">
          <button
            onClick={() => setMode('invite')}
            className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
              mode === 'invite' ? 'bg-indigo-600 text-white' : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            Join with invite
          </button>
          <button
            onClick={() => setMode('login')}
            className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
              mode === 'login' ? 'bg-indigo-600 text-white' : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            Log in
          </button>
        </div>

        {mode === 'invite' && (
          <div className="space-y-3">
            <input
              className="w-full rounded-lg bg-zinc-800 px-4 py-3 text-sm outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/50"
              placeholder="Hub address (e.g., http://192.168.1.50:3000)"
              value={hubAddress}
              onChange={e => setHubAddress(e.target.value)}
            />
            <input
              className="w-full rounded-lg bg-zinc-800 px-4 py-3 text-sm outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/50"
              placeholder="Invite code"
              value={inviteCode}
              onChange={e => setInviteCode(e.target.value)}
            />
            <input
              className="w-full rounded-lg bg-zinc-800 px-4 py-3 text-sm outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/50"
              placeholder="Your name"
              value={name}
              onChange={e => setName(e.target.value)}
            />
            <input
              className="w-full rounded-lg bg-zinc-800 px-4 py-3 text-sm outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/50"
              placeholder="Email"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
            <input
              className="w-full rounded-lg bg-zinc-800 px-4 py-3 text-sm outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/50"
              placeholder="Password"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            <button
              onClick={handleInvite}
              disabled={loading || !inviteCode || !email || !name || !password}
              className="w-full rounded-lg bg-indigo-600 py-3 text-sm font-medium text-white hover:bg-indigo-500 transition-colors disabled:opacity-40"
            >
              {loading ? 'Joining...' : 'Join'}
            </button>
          </div>
        )}

        {mode === 'login' && (
          <div className="space-y-3">
            <input
              className="w-full rounded-lg bg-zinc-800 px-4 py-3 text-sm outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/50"
              placeholder="Hub address (e.g., http://192.168.1.50:3000)"
              value={hubAddress}
              onChange={e => setHubAddress(e.target.value)}
            />
            <input
              className="w-full rounded-lg bg-zinc-800 px-4 py-3 text-sm outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/50"
              placeholder="Email"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
            <input
              className="w-full rounded-lg bg-zinc-800 px-4 py-3 text-sm outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/50"
              placeholder="Password"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            <button
              onClick={handleLogin}
              disabled={loading || !email || !password}
              className="w-full rounded-lg bg-indigo-600 py-3 text-sm font-medium text-white hover:bg-indigo-500 transition-colors disabled:opacity-40"
            >
              {loading ? 'Logging in...' : 'Log in'}
            </button>
          </div>
        )}

        {error && (
          <p className="text-red-400 text-sm text-center">{error}</p>
        )}
      </div>
    </div>
  )
}
