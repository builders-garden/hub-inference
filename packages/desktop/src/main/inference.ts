import { app } from 'electron'
import { join } from 'path'

// Dynamic import to avoid CJS/ESM conflict — @qvac/sdk is ESM-only
// In packaged app, @qvac/sdk lives in extraResources/node_modules
let sdk: any = null
async function getSDK() {
  if (!sdk) {
    if (app.isPackaged) {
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
  type: 'llm' | 'whisper'
}

// Known model name → SDK constant + type mapping
const MODEL_REGISTRY: Record<string, { sdkConstant: string; type: 'llm' | 'whisper' }> = {
  'llama-3.2-1b': { sdkConstant: 'LLAMA_3_2_1B_INST_Q4_0', type: 'llm' },
  'whisper-tiny': { sdkConstant: 'WHISPER_TINY_Q8_0', type: 'whisper' },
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

  getModelType(modelName: string): 'llm' | 'whisper' {
    return MODEL_REGISTRY[modelName]?.type || 'llm'
  }

  private async ensureLoaded(modelName: string): Promise<LoadedModel> {
    const existing = this.loaded.get(modelName)
    if (existing) return existing

    const info = this.models.get(modelName)
    if (!info) throw new Error(`Unknown model: ${modelName}`)

    const sdkModule = await getSDK()
    const registry = MODEL_REGISTRY[modelName]
    const modelSrc = registry ? sdkModule[registry.sdkConstant] : modelName
    const modelType = registry?.type || 'llm'

    const loadOpts: any = {
      modelSrc,
      modelType: modelType === 'whisper' ? 'whispercpp-transcription' : modelType,
    }

    // Whisper runs locally (SDK doesn't support delegated transcription).
    // LLM models use P2P delegation to the provider.
    if (modelType === 'whisper') {
      loadOpts.modelConfig = {
        vadModelSrc: sdkModule.VAD_SILERO_5_1_2,
        audio_format: 's16le',
      }
    } else {
      loadOpts.delegate = {
        topic: info.topic_hex,
        providerPublicKey: info.provider_public_key,
        timeout: 10_000,
      }
    }

    const modelId = await sdkModule.loadModel(loadOpts)

    const loaded: LoadedModel = { modelId, info, type: modelType }
    this.loaded.set(modelName, loaded)
    return loaded
  }

  async complete(
    modelName: string,
    history: { role: string; content: string }[],
    onToken: (token: string) => void
  ): Promise<{ tokensUsed: number }> {
    const loaded = await this.ensureLoaded(modelName)
    const { completion } = await getSDK()
    const result = completion({ modelId: loaded.modelId, history, stream: true })

    let completionTokens = 0
    for await (const token of result.tokenStream) {
      completionTokens++
      onToken(token)
    }

    const stats = await result.stats
    const sdkTotal = (stats?.prompt_tokens ?? 0) + (stats?.completion_tokens ?? 0)

    let tokensUsed: number
    if (sdkTotal > 0) {
      tokensUsed = sdkTotal
    } else {
      const promptChars = history.reduce((sum, m) => sum + m.content.length, 0)
      const promptTokens = Math.ceil(promptChars / 4)
      tokensUsed = promptTokens + completionTokens
    }

    return { tokensUsed }
  }

  async transcribe(
    modelName: string,
    audioBuffer: Buffer
  ): Promise<{ text: string; tokensUsed: number }> {
    const loaded = await this.ensureLoaded(modelName)
    if (loaded.type !== 'whisper') {
      throw new Error(`Model ${modelName} is not a whisper model`)
    }

    const { transcribe } = await getSDK()
    const text = await transcribe({
      modelId: loaded.modelId,
      audioChunk: audioBuffer,
    })

    // Estimate tokens: ~1 token per 4 chars of output + base cost for audio processing
    const tokensUsed = Math.max(10, Math.ceil(text.length / 4) + 50)
    return { text, tokensUsed }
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
