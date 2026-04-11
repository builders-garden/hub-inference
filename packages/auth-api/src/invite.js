import QRCode from 'qrcode'

export function encodeInvitePayload({ api, code }) {
  return Buffer.from(JSON.stringify({ api, code })).toString('base64url')
}

export function decodeInvitePayload(encoded) {
  return JSON.parse(Buffer.from(encoded, 'base64url').toString())
}

export async function generateQrDataUrl(apiAddress, code) {
  const payload = JSON.stringify({ api: apiAddress, code })
  return QRCode.toDataURL(payload)
}

export async function generateQrFile(apiAddress, code, outputPath) {
  const payload = JSON.stringify({ api: apiAddress, code })
  await QRCode.toFile(outputPath, payload)
  return outputPath
}
