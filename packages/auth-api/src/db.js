import Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import cryptoRandomString from 'crypto-random-string'

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

export function createDb(path) {
  const sqlite = new Database(path)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS quotas (
      member_id TEXT PRIMARY KEY REFERENCES members(id),
      tokens_remaining INTEGER NOT NULL DEFAULT 0,
      tokens_used INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS models (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      topic_hex TEXT NOT NULL,
      provider_public_key TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'online'
    );

    CREATE TABLE IF NOT EXISTS invite_codes (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      default_quota INTEGER NOT NULL DEFAULT 0,
      used_by_member_id TEXT REFERENCES members(id),
      used_at TEXT
    );

    CREATE TABLE IF NOT EXISTS usage_logs (
      id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL REFERENCES members(id),
      model_id TEXT NOT NULL,
      tokens_used INTEGER NOT NULL,
      timestamp TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `)

  const stmts = {
    insertMember: sqlite.prepare(
      'INSERT INTO members (id, email, name, password_hash) VALUES (?, ?, ?, ?)'
    ),
    findMemberByEmail: sqlite.prepare('SELECT * FROM members WHERE email = ?'),
    listMembers: sqlite.prepare(`
      SELECT m.*, q.tokens_remaining, q.tokens_used
      FROM members m LEFT JOIN quotas q ON m.id = q.member_id
    `),
    insertQuota: sqlite.prepare(
      'INSERT INTO quotas (member_id, tokens_remaining, tokens_used) VALUES (?, 0, 0)'
    ),
    getQuota: sqlite.prepare('SELECT * FROM quotas WHERE member_id = ?'),
    setQuota: sqlite.prepare('UPDATE quotas SET tokens_remaining = ? WHERE member_id = ?'),
    decrementQuota: sqlite.prepare(`
      UPDATE quotas
      SET tokens_used = tokens_used + ?,
          tokens_remaining = MAX(0, tokens_remaining - ?)
      WHERE member_id = ?
    `),
    insertUsageLog: sqlite.prepare(
      'INSERT OR IGNORE INTO usage_logs (id, member_id, model_id, tokens_used) VALUES (?, ?, ?, ?)'
    ),
    insertModel: sqlite.prepare(
      'INSERT INTO models (id, name, description, topic_hex, provider_public_key) VALUES (?, ?, ?, ?, ?)'
    ),
    listModels: sqlite.prepare('SELECT * FROM models'),
    removeModel: sqlite.prepare('DELETE FROM models WHERE name = ?'),
    insertInviteCode: sqlite.prepare(
      'INSERT INTO invite_codes (id, code, expires_at, default_quota) VALUES (?, ?, ?, ?)'
    ),
    findInviteCode: sqlite.prepare('SELECT * FROM invite_codes WHERE code = ?'),
    redeemInviteCode: sqlite.prepare(
      `UPDATE invite_codes SET used_by_member_id = ?, used_at = datetime('now') WHERE code = ?`
    ),
  }

  return {
    createMember({ email, name, passwordHash }) {
      const id = randomUUID()
      stmts.insertMember.run(id, email, name, passwordHash)
      stmts.insertQuota.run(id)
      return { id, email, name }
    },

    findMemberByEmail(email) {
      return stmts.findMemberByEmail.get(email) ?? null
    },

    listMembers() {
      return stmts.listMembers.all()
    },

    getQuota(memberId) {
      return stmts.getQuota.get(memberId)
    },

    setQuota(memberId, tokens) {
      stmts.setQuota.run(tokens, memberId)
    },

    recordUsage: sqlite.transaction(({ id, memberId, modelId, tokensUsed }) => {
      const result = stmts.insertUsageLog.run(id, memberId, modelId, tokensUsed)
      if (result.changes === 0) return // idempotency: INSERT OR IGNORE did nothing
      stmts.decrementQuota.run(tokensUsed, tokensUsed, memberId)
    }),

    addModel({ name, description = '', topicHex, providerPublicKey }) {
      const id = randomUUID()
      stmts.insertModel.run(id, name, description, topicHex, providerPublicKey)
      return { id, name }
    },

    listModels() {
      return stmts.listModels.all()
    },

    removeModel(name) {
      stmts.removeModel.run(name)
    },

    createInviteCode({ expiresInMs = SEVEN_DAYS_MS, defaultQuota = 0 } = {}) {
      const id = randomUUID()
      const code = cryptoRandomString({ length: 12, type: 'alphanumeric' })
      const expiresAt = new Date(Date.now() + expiresInMs).toISOString()
      stmts.insertInviteCode.run(id, code, expiresAt, defaultQuota)
      return { id, code, expiresAt, defaultQuota }
    },

    validateInviteCode(code) {
      const row = stmts.findInviteCode.get(code)
      if (!row) return { valid: false, reason: 'not_found' }
      if (row.used_by_member_id) return { valid: false, reason: 'already_used' }
      if (new Date(row.expires_at) < new Date()) return { valid: false, reason: 'expired' }
      return { valid: true, defaultQuota: row.default_quota }
    },

    redeemInviteCode(code, memberId) {
      stmts.redeemInviteCode.run(memberId, code)
    },

    close() {
      sqlite.close()
    }
  }
}
