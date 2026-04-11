import { app, BrowserWindow, ipcMain } from 'electron'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { HubClient } from './hub-client'
import { InferenceManager } from './inference'
import { QuotaManager } from './quota'
import { createLocalApiServer } from './local-api'

app.commandLine.appendSwitch('no-sandbox')

// Packaged app: electron-builder puts SDK deps under resources/node_modules (see electron-builder.yml).
if (app.isPackaged && process.resourcesPath) {
  const req = createRequire(import.meta.url)
  const { globalPaths } = req('module') as { globalPaths: string[] }
  for (const dir of [
    join(process.resourcesPath, 'node_modules'),
    join(process.resourcesPath, 'app.asar.unpacked', 'node_modules')
  ]) {
    if (existsSync(dir) && !globalPaths.includes(dir)) {
      globalPaths.unshift(dir)
    }
  }
}

// WSL / remote desktop / broken GL drivers: GPU process can crash in a loop (MESA ZINK, D3D12).
// Auto-off under WSL; set HUB_INFERENCE_DISABLE_GPU=0 to force GPU on, or =1 to disable elsewhere.
const disableGpu =
  process.env['HUB_INFERENCE_DISABLE_GPU'] === '1' ||
  (process.env['WSL_DISTRO_NAME'] && process.env['HUB_INFERENCE_DISABLE_GPU'] !== '0')
if (disableGpu) {
  app.disableHardwareAcceleration()
}

let win: BrowserWindow | null = null
const hubClient = new HubClient()
const inference = new InferenceManager()
const quota = new QuotaManager()
let localApiServer: any = null

function createWindow(): void {
  win = new BrowserWindow({
    title: 'Hub Inference',
    width: 900,
    height: 670,
    show: false,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.on('ready-to-show', () => win!.show())
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function setupHandlers(): void {
  ipcMain.handle('register', async (_e, apiBase, email, name, password, inviteCode) => {
    hubClient.configure({ api: apiBase, code: inviteCode })
    const result = await hubClient.register(email, name, password, inviteCode)
    await initSession()
    return result
  })

  ipcMain.handle('login', async (_e, apiBase, email, password) => {
    hubClient.configure({ api: apiBase, code: '' })
    const result = await hubClient.login(email, password)
    await initSession()
    return result
  })

  ipcMain.handle('get-models', () => {
    const names = inference.getAvailableModelNames()
    return names.map(name => ({ name, type: inference.getModelType(name) }))
  })

  ipcMain.handle('get-quota', () => ({
    remaining: quota.remaining,
    used: quota.used
  }))

  ipcMain.handle('infer', async (_e, model, history) => {
    if (!quota.hasSufficientQuota()) {
      throw new Error('Quota depleted')
    }
    const requestId = crypto.randomUUID()
    const startTime = Date.now()
    let firstTokenTime = 0
    let tokenCount = 0
    const { tokensUsed } = await inference.complete(model, history, (token) => {
      tokenCount++
      if (tokenCount === 1) {
        firstTokenTime = Date.now() - startTime
      }
      win?.webContents.send('token', token)
    })
    const totalTime = Date.now() - startTime
    const tps = tokenCount > 0 ? (tokenCount / (totalTime / 1000)).toFixed(1) : '0'
    win?.webContents.send('infer-done', { tokensUsed, ttft: firstTokenTime, totalTime, tps: parseFloat(tps), tokenCount })

    quota.recordLocal(tokensUsed)
    hubClient.reportUsage(requestId, model, tokensUsed).catch(() => {
      quota.queueUsageReport({ id: requestId, modelId: model, tokensUsed })
    })
  })

  ipcMain.handle('transcribe', async (_e, model, audioBase64) => {
    if (!quota.hasSufficientQuota()) {
      throw new Error('Quota depleted')
    }
    const audioBuffer = Buffer.from(audioBase64, 'base64')
    const requestId = crypto.randomUUID()
    const { text, tokensUsed } = await inference.transcribe(model, audioBuffer)

    quota.recordLocal(tokensUsed)
    hubClient.reportUsage(requestId, model, tokensUsed).catch(() => {
      quota.queueUsageReport({ id: requestId, modelId: model, tokensUsed })
    })

    return { text, tokensUsed }
  })

  ipcMain.handle('get-api-endpoint', () => 'http://127.0.0.1:11434')

  ipcMain.handle('get-session', () => {
    if (!hubClient.token) return null
    return { loggedIn: true, apiBase: hubClient.apiBase }
  })
}

async function initSession() {
  const models = await hubClient.getModels()
  inference.setAvailableModels(models)
  const serverQuota = await hubClient.getQuota()
  quota.sync(serverQuota)

  if (!localApiServer) {
    localApiServer = createLocalApiServer(inference, quota, hubClient)
  }

  const pending = quota.drainPendingReports()
  for (const report of pending) {
    hubClient.reportUsage(report.id, report.modelId, report.tokensUsed).catch(() => {
      quota.queueUsageReport(report)
    })
  }
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.hub-inference')
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Grant microphone permission for whisper transcription
  const { session } = require('electron')
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media') {
      callback(true)
    } else {
      callback(false)
    }
  })

  createWindow()
  setupHandlers()
})

app.on('window-all-closed', async () => {
  await inference.unloadAll()
  localApiServer?.close()
  if (process.platform !== 'darwin') app.quit()
})
