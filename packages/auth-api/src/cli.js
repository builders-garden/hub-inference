#!/usr/bin/env node
import { Command } from 'commander'
import { createDb } from './db.js'
import { buildServer } from './server.js'
import { generateQrDataUrl, generateQrFile } from './invite.js'
import { resolve } from 'node:path'

const program = new Command()
const DEFAULT_DB = resolve(process.cwd(), 'hub.db')

program.name('hub-admin').description('Coworking hub inference admin CLI')

program
  .command('init')
  .description('Initialize the database')
  .option('--db <path>', 'Database path', DEFAULT_DB)
  .action((opts) => {
    const db = createDb(opts.db)
    db.close()
    console.log(`Database initialized at ${opts.db}`)
  })

const model = program.command('model').description('Manage models')

model
  .command('add <name> <topic> <key>')
  .description('Register a provider model')
  .option('--db <path>', 'Database path', DEFAULT_DB)
  .option('--description <desc>', 'Model description', '')
  .action((name, topic, key, opts) => {
    const db = createDb(opts.db)
    db.addModel({ name, topicHex: topic, providerPublicKey: key, description: opts.description })
    db.close()
    console.log(`Model "${name}" registered`)
  })

model
  .command('list')
  .description('List registered models')
  .option('--db <path>', 'Database path', DEFAULT_DB)
  .action((opts) => {
    const db = createDb(opts.db)
    const models = db.listModels()
    db.close()
    if (models.length === 0) {
      console.log('No models registered')
      return
    }
    console.table(models.map(m => ({ name: m.name, topic: m.topic_hex, status: m.status })))
  })

model
  .command('remove <name>')
  .description('Remove a model')
  .option('--db <path>', 'Database path', DEFAULT_DB)
  .action((name, opts) => {
    const db = createDb(opts.db)
    db.removeModel(name)
    db.close()
    console.log(`Model "${name}" removed`)
  })

const member = program.command('member').description('Manage members')

member
  .command('invite')
  .description('Generate an invite code + QR code')
  .option('--db <path>', 'Database path', DEFAULT_DB)
  .requiredOption('--api <address>', 'Auth API LAN address (e.g., http://192.168.1.50:3000)')
  .option('--qr-file <path>', 'Save QR code to file')
  .option('--quota <tokens>', 'Default token quota for new member', '0')
  .action(async (opts) => {
    const db = createDb(opts.db)
    const invite = db.createInviteCode({ defaultQuota: parseInt(opts.quota, 10) })
    db.close()
    console.log(`Invite code: ${invite.code}`)
    console.log(`Expires: ${invite.expiresAt}`)
    if (opts.qrFile) {
      await generateQrFile(opts.api, invite.code, opts.qrFile)
      console.log(`QR code saved to ${opts.qrFile}`)
    } else {
      const dataUrl = await generateQrDataUrl(opts.api, invite.code)
      console.log(`QR data URL: ${dataUrl}`)
    }
  })

member
  .command('list')
  .description('List members and usage')
  .option('--db <path>', 'Database path', DEFAULT_DB)
  .action((opts) => {
    const db = createDb(opts.db)
    const members = db.listMembers()
    db.close()
    if (members.length === 0) {
      console.log('No members registered')
      return
    }
    console.table(members.map(m => ({
      id: m.id.slice(0, 8),
      name: m.name,
      email: m.email,
      tokens_remaining: m.tokens_remaining ?? 0,
      tokens_used: m.tokens_used ?? 0
    })))
  })

member
  .command('set-quota <memberId> <tokens>')
  .description('Set token quota for a member')
  .option('--db <path>', 'Database path', DEFAULT_DB)
  .action((memberId, tokens, opts) => {
    const db = createDb(opts.db)
    db.setQuota(memberId, parseInt(tokens, 10))
    db.close()
    console.log(`Quota set to ${tokens} tokens for member ${memberId}`)
  })

program
  .command('start')
  .description('Start the Auth API server')
  .option('--db <path>', 'Database path', DEFAULT_DB)
  .option('-p, --port <number>', 'Port', '3000')
  .option('-H, --host <address>', 'Host', '0.0.0.0')
  .action(async (opts) => {
    const app = buildServer({ dbPath: opts.db })
    await app.listen({ port: parseInt(opts.port, 10), host: opts.host })
    console.log(`Auth API listening on ${opts.host}:${opts.port}`)
  })

program.parse()
