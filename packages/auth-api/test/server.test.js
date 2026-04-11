import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { buildServer } from '../src/server.js'

describe('API', () => {
  let app

  beforeEach(async () => {
    app = buildServer({ dbPath: ':memory:' })
    await app.ready()
  })

  afterEach(async () => {
    await app.close()
  })

  describe('POST /auth/register', () => {
    it('registers with valid invite code', async () => {
      const invite = app.db.createInviteCode()
      const res = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'test@hub.co', name: 'Test', password: 'pass123', inviteCode: invite.code }
      })
      expect(res.statusCode).toBe(201)
      expect(res.json().token).toBeDefined()
    })

    it('returns 400 for invalid invite code', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'test@hub.co', name: 'Test', password: 'pass123', inviteCode: 'bad' }
      })
      expect(res.statusCode).toBe(400)
    })

    it('returns 409 for already-used invite code', async () => {
      const invite = app.db.createInviteCode()
      await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'a@hub.co', name: 'A', password: 'p', inviteCode: invite.code }
      })
      const res = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'b@hub.co', name: 'B', password: 'p', inviteCode: invite.code }
      })
      expect(res.statusCode).toBe(409)
    })
  })

  describe('POST /auth/login', () => {
    it('returns JWT for valid credentials', async () => {
      const invite = app.db.createInviteCode()
      await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'test@hub.co', name: 'Test', password: 'pass123', inviteCode: invite.code }
      })
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'test@hub.co', password: 'pass123' }
      })
      expect(res.statusCode).toBe(200)
      expect(res.json().token).toBeDefined()
    })

    it('returns 401 for wrong password', async () => {
      const invite = app.db.createInviteCode()
      await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'test@hub.co', name: 'Test', password: 'pass123', inviteCode: invite.code }
      })
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'test@hub.co', password: 'wrong' }
      })
      expect(res.statusCode).toBe(401)
    })
  })

  describe('authenticated endpoints', () => {
    let token

    beforeEach(async () => {
      const invite = app.db.createInviteCode()
      const res = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'test@hub.co', name: 'Test', password: 'pass123', inviteCode: invite.code }
      })
      token = res.json().token
    })

    it('GET /models returns model list', async () => {
      app.db.addModel({ name: 'llama', topicHex: 'aaa', providerPublicKey: 'bbb' })
      const res = await app.inject({
        method: 'GET',
        url: '/models',
        headers: { authorization: `Bearer ${token}` }
      })
      expect(res.statusCode).toBe(200)
      expect(res.json()).toHaveLength(1)
    })

    it('GET /quota returns quota', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/quota',
        headers: { authorization: `Bearer ${token}` }
      })
      expect(res.statusCode).toBe(200)
      expect(res.json().tokens_remaining).toBeDefined()
    })

    it('POST /usage records usage with idempotency', async () => {
      const member = app.db.findMemberByEmail('test@hub.co')
      app.db.setQuota(member.id, 1000)

      const res1 = await app.inject({
        method: 'POST',
        url: '/usage',
        headers: { authorization: `Bearer ${token}` },
        payload: { id: 'req-1', modelId: 'llama', tokensUsed: 100 }
      })
      expect(res1.statusCode).toBe(200)

      // Duplicate — should be ignored
      const res2 = await app.inject({
        method: 'POST',
        url: '/usage',
        headers: { authorization: `Bearer ${token}` },
        payload: { id: 'req-1', modelId: 'llama', tokensUsed: 100 }
      })
      expect(res2.statusCode).toBe(200)

      const quota = await app.inject({
        method: 'GET',
        url: '/quota',
        headers: { authorization: `Bearer ${token}` }
      })
      expect(quota.json().tokens_remaining).toBe(900)
    })

    it('returns 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/models' })
      expect(res.statusCode).toBe(401)
    })
  })
})
