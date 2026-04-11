import { app } from 'electron'
import { join } from 'path'
import { createRequire } from 'module'

// Dynamic import to avoid CJS/ESM conflict — @qvac/sdk is ESM-only
// In packaged app, @qvac/sdk lives in extraResources/node_modules
let sdk: any = null
async function getSDK() {
  if (!sdk) {
    if (app.isPackaged) {
      // Packaged: resolve from extraResources
      const resourcePath = join(process.resourcesPath, 'node_modules', '@qvac', 'sdk')
      sdk = await import(resourcePath)
    } else {
      sdk = await import('@qvac/sdk')
    }
  }
  return sdk
}

interface ModelInfo {
  name: string
  topic_hex: string
  provider_public_key: string
}

interface LoadedModel {
  modelId: string
  info: ModelInfo
}

export class InferenceManager {
  private models: Map<string, ModelInfo> = new Map()
  private loaded: Map<string, LoadedModel> = new Map()

  setAvailableModels(models: ModelInfo[]) {
    this.models.clear()
    for (const m of models) {
      this.models.set(m.name, m)
    }
  }

  getAvailableModelNames(): string[] {
    return [...this.models.keys()]
  }

  private async ensureLoaded(modelName: string): Promise<string> {
    const existing = this.loaded.get(modelName)
    if (existing) return existing.modelId

    const info = this.models.get(modelName)
    if (!info) throw new Error(`Unknown model: ${modelName}`)

    const { loadModel, LLAMA_3_2_1B_INST_Q4_0 } = await getSDK()
    // Map model aliases to SDK constants
    // TODO: store the SDK model constant in the Auth API model registry
    const MODEL_MAP: Record<string, any> = {
      'llama-3.2-1b': LLAMA_3_2_1B_INST_Q4_0,
    }
    const modelSrc = MODEL_MAP[modelName] || modelName

    const modelId = await loadModel({
      modelSrc,
      modelType: 'llm',
      delegate: {
        topic: info.topic_hex,
        providerPublicKey: info.provider_public_key,
        timeout: 10_000,
      }
    })

    this.loaded.set(modelName, { modelId, info })
    return modelId
  }

  async complete(
    modelName: string,
    history: { role: string; content: string }[],
    onToken: (token: string) => void
  ): Promise<{ tokensUsed: number }> {
    const modelId = await this.ensureLoaded(modelName)
    const { completion } = await getSDK()
    const result = completion({ modelId, history, stream: true })

    // Count completion tokens from the stream (each chunk ≈ 1 token)
    let completionTokens = 0
    for await (const token of result.tokenStream) {
      completionTokens++
      onToken(token)
    }

    // Try SDK stats first, fall back to client-side counting
    const stats = await result.stats
    const sdkTotal = (stats?.prompt_tokens ?? 0) + (stats?.completion_tokens ?? 0)

    let tokensUsed: number
    if (sdkTotal > 0) {
      tokensUsed = sdkTotal
    } else {
      // Estimate prompt tokens: ~1 token per 4 characters
      const promptChars = history.reduce((sum, m) => sum + m.content.length, 0)
      const promptTokens = Math.ceil(promptChars / 4)
      tokensUsed = promptTokens + completionTokens
    }

    return { tokensUsed }
  }

  async unloadAll() {
    const { unloadModel } = await getSDK()
    for (const [name, { modelId }] of this.loaded) {
      try {
        await unloadModel({ modelId })
      } catch (e) {
        console.error(`Failed to unload ${name}:`, e)
      }
    }
    this.loaded.clear()
  }
}
