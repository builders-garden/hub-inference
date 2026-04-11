import { describe, it, expect, beforeEach } from 'vitest'
import { createDb } from '../src/db.js'

describe('db', () => {
  let db

  beforeEach(() => {
    db = createDb(':memory:')
  })

  describe('members', () => {
    it('creates a member', () => {
      const member = db.createMember({ email: 'test@hub.co', name: 'Test', passwordHash: 'hash123' })
      expect(member.id).toBeDefined()
      expect(member.email).toBe('test@hub.co')
    })

    it('finds member by email', () => {
      db.createMember({ email: 'test@hub.co', name: 'Test', passwordHash: 'hash123' })
      const found = db.findMemberByEmail('test@hub.co')
      expect(found.name).toBe('Test')
    })

    it('returns null for unknown email', () => {
      expect(db.findMemberByEmail('nobody@hub.co')).toBeNull()
    })

    it('lists all members with usage', () => {
      db.createMember({ email: 'a@hub.co', name: 'A', passwordHash: 'h' })
      db.createMember({ email: 'b@hub.co', name: 'B', passwordHash: 'h' })
      const list = db.listMembers()
      expect(list).toHaveLength(2)
    })
  })

  describe('quotas', () => {
    it('initializes quota on member creation', () => {
      const member = db.createMember({ email: 'test@hub.co', name: 'Test', passwordHash: 'hash' })
      const quota = db.getQuota(member.id)
      expect(quota.tokens_remaining).toBe(0)
      expect(quota.tokens_used).toBe(0)
    })

    it('sets quota', () => {
      const member = db.createMember({ email: 'test@hub.co', name: 'Test', passwordHash: 'hash' })
      db.setQuota(member.id, 50000)
      const quota = db.getQuota(member.id)
      expect(quota.tokens_remaining).toBe(50000)
    })

    it('decrements quota and floors at zero', () => {
      const member = db.createMember({ email: 'test@hub.co', name: 'Test', passwordHash: 'hash' })
      db.setQuota(member.id, 100)
      db.recordUsage({ id: 'req-1', memberId: member.id, modelId: 'llm-1', tokensUsed: 80 })
      expect(db.getQuota(member.id).tokens_remaining).toBe(20)
      db.recordUsage({ id: 'req-2', memberId: member.id, modelId: 'llm-1', tokensUsed: 50 })
      expect(db.getQuota(member.id).tokens_remaining).toBe(0)
    })

    it('ignores duplicate usage reports (idempotency)', () => {
      const member = db.createMember({ email: 'test@hub.co', name: 'Test', passwordHash: 'hash' })
      db.setQuota(member.id, 100)
      db.recordUsage({ id: 'req-1', memberId: member.id, modelId: 'llm-1', tokensUsed: 30 })
      db.recordUsage({ id: 'req-1', memberId: member.id, modelId: 'llm-1', tokensUsed: 30 })
      expect(db.getQuota(member.id).tokens_remaining).toBe(70)
    })
  })

  describe('models', () => {
    it('adds and lists models', () => {
      db.addModel({ name: 'llama-3.2-1b', description: 'Llama', topicHex: 'aaa', providerPublicKey: 'bbb' })
      const models = db.listModels()
      expect(models).toHaveLength(1)
      expect(models[0].name).toBe('llama-3.2-1b')
    })

    it('removes a model by name', () => {
      db.addModel({ name: 'llama-3.2-1b', description: '', topicHex: 'aaa', providerPublicKey: 'bbb' })
      db.removeModel('llama-3.2-1b')
      expect(db.listModels()).toHaveLength(0)
    })
  })

  describe('invite_codes', () => {
    it('creates an invite code', () => {
      const invite = db.createInviteCode()
      expect(invite.code).toBeDefined()
      expect(invite.code.length).toBeGreaterThan(8)
    })

    it('validates a valid invite code', () => {
      const invite = db.createInviteCode()
      const result = db.validateInviteCode(invite.code)
      expect(result.valid).toBe(true)
    })

    it('rejects an already-used invite code', () => {
      const invite = db.createInviteCode()
      const member = db.createMember({ email: 'a@b.co', name: 'A', passwordHash: 'h' })
      db.redeemInviteCode(invite.code, member.id)
      const result = db.validateInviteCode(invite.code)
      expect(result.valid).toBe(false)
      expect(result.reason).toBe('already_used')
    })

    it('rejects an expired invite code', () => {
      const invite = db.createInviteCode({ expiresInMs: -1000 })
      const result = db.validateInviteCode(invite.code)
      expect(result.valid).toBe(false)
      expect(result.reason).toBe('expired')
    })

    it('rejects an unknown invite code', () => {
      const result = db.validateInviteCode('nonexistent')
      expect(result.valid).toBe(false)
      expect(result.reason).toBe('not_found')
    })
  })
})
