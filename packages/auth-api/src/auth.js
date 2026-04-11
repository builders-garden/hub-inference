import jwt from 'jsonwebtoken'
import { randomBytes } from 'node:crypto'

let secret = null

export function initSecret(providedSecret) {
  secret = providedSecret || randomBytes(32).toString('hex')
  return secret
}

export function signToken(member) {
  if (!secret) throw new Error('JWT secret not initialized')
  return jwt.sign({ sub: member.id, name: member.name }, secret, { expiresIn: '24h' })
}

export function verifyToken(token) {
  if (!secret) throw new Error('JWT secret not initialized')
  return jwt.verify(token, secret)
}
