import Fastify from 'fastify'
import cors from '@fastify/cors'
import bcrypt from 'bcrypt'
import { createDb } from './db.js'
import { initSecret, signToken, verifyToken } from './auth.js'

export function buildServer({ dbPath = 'hub.db', jwtSecret } = {}) {
  const app = Fastify({ logger: false })
  const db = createDb(dbPath)
  initSecret(jwtSecret)

  app.decorate('db', db)
  app.register(cors)

  // Auth middleware as standalone function
  async function authenticate(request, reply) {
    const header = request.headers.authorization
    if (!header?.startsWith('Bearer ')) {
      return reply.status(401).send({ error: 'Unauthorized' })
    }
    try {
      request.member = verifyToken(header.slice(7))
    } catch {
      return reply.status(401).send({ error: 'Invalid token' })
    }
  }

  // POST /auth/register
  app.post('/auth/register', async (request, reply) => {
    const { email, name, password, inviteCode } = request.body
    const validation = db.validateInviteCode(inviteCode)
    if (!validation.valid) {
      const status = validation.reason === 'already_used' ? 409 : 400
      return reply.status(status).send({ error: validation.reason })
    }
    if (db.findMemberByEmail(email)) {
      return reply.status(409).send({ error: 'email_taken' })
    }
    const passwordHash = await bcrypt.hash(password, 10)
    const member = db.createMember({ email, name, passwordHash })
    db.redeemInviteCode(inviteCode, member.id)
    if (validation.defaultQuota > 0) {
      db.setQuota(member.id, validation.defaultQuota)
    }
    const token = signToken(member)
    return reply.status(201).send({ token, member: { id: member.id, name: member.name } })
  })

  // POST /auth/login
  app.post('/auth/login', async (request, reply) => {
    const { email, password } = request.body
    const member = db.findMemberByEmail(email)
    if (!member) return reply.status(401).send({ error: 'Invalid credentials' })
    const valid = await bcrypt.compare(password, member.password_hash)
    if (!valid) return reply.status(401).send({ error: 'Invalid credentials' })
    const token = signToken({ id: member.id, name: member.name })
    return reply.send({ token, member: { id: member.id, name: member.name } })
  })

  // GET /models
  app.get('/models', { preHandler: [authenticate] }, async () => {
    return db.listModels()
  })

  // GET /quota
  app.get('/quota', { preHandler: [authenticate] }, async (request) => {
    return db.getQuota(request.member.sub)
  })

  // POST /usage
  app.post('/usage', { preHandler: [authenticate] }, async (request) => {
    const { id, modelId, tokensUsed } = request.body
    db.recordUsage({ id, memberId: request.member.sub, modelId, tokensUsed })
    return { ok: true }
  })

  app.addHook('onClose', () => db.close())

  return app
}
