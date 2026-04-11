import { describe, it, expect } from 'vitest'
import { encodeInvitePayload, decodeInvitePayload, generateQrDataUrl } from '../src/invite.js'

describe('invite', () => {
  it('encodes and decodes an invite payload', () => {
    const payload = { api: 'http://192.168.1.50:3000', code: 'abc123' }
    const encoded = encodeInvitePayload(payload)
    expect(typeof encoded).toBe('string')
    const decoded = decodeInvitePayload(encoded)
    expect(decoded).toEqual(payload)
  })

  it('generates a QR code data URL', async () => {
    const dataUrl = await generateQrDataUrl('http://192.168.1.50:3000', 'abc123')
    expect(dataUrl).toMatch(/^data:image\/png;base64,/)
  })
})
