#!/usr/bin/env node
// Fixes the @qvac/translation-nmtcpp stub after npm install
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const stubDir = resolve(__dirname, '../node_modules/@qvac/translation-nmtcpp')

mkdirSync(stubDir, { recursive: true })

writeFileSync(resolve(stubDir, 'package.json'), JSON.stringify({
  name: "@qvac/translation-nmtcpp",
  version: "0.0.0-stub",
  type: "module",
  main: "index.js",
  exports: { ".": "./index.js", "./addonLogging.js": "./addonLogging.js" }
}, null, 2))

writeFileSync(resolve(stubDir, 'index.js'), `class TranslationNmtcpp {
  constructor() { throw new Error("@qvac/translation-nmtcpp not installed"); }
}
TranslationNmtcpp.ModelTypes = { Opus: "Opus", IndicTrans: "IndicTrans", Bergamot: "Bergamot" };
export default TranslationNmtcpp;
export { TranslationNmtcpp };
`)

writeFileSync(resolve(stubDir, 'addonLogging.js'), `export default { setLogger(cb) {} };\n`)

console.log('Translation stub fixed')
