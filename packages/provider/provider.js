import {
  startQVACProvider,
  loadModel,
  LLAMA_3_2_1B_INST_Q4_0,
  WHISPER_TINY_Q8_0,
  VAD_SILERO_5_1_2,
} from '@qvac/sdk'

const topic = process.argv[2]
const modelType = process.argv[3] || 'llm'

if (!topic) {
  console.error('Usage: node provider.js <topic-hex> [model-type]')
  console.error('')
  console.error('Model types:')
  console.error('  llm      — Llama 3.2 1B (default)')
  console.error('  whisper  — Whisper Tiny Q8_0')
  console.error('')
  console.error('Example:')
  console.error('  node provider.js abc123def456 llm')
  console.error('  node provider.js abc123def456 whisper')
  process.exit(1)
}

const MODELS = {
  llm: {
    modelSrc: LLAMA_3_2_1B_INST_Q4_0,
    modelType: 'llm',
  },
  whisper: {
    modelSrc: WHISPER_TINY_Q8_0,
    modelType: 'whispercpp-transcription',
    modelConfig: {
      vadModelSrc: VAD_SILERO_5_1_2,
    },
  },
}

const config = MODELS[modelType]
if (!config) {
  console.error(`Unknown model type: ${modelType}`)
  console.error(`Available: ${Object.keys(MODELS).join(', ')}`)
  process.exit(1)
}

console.log(`Starting provider...`)
console.log(`Topic: ${topic}`)
console.log(`Model type: ${modelType}`)

try {
  const modelId = await loadModel({
    ...config,
    onProgress: (progress) => {
      console.log(`Download: ${progress.percentage.toFixed(1)}%`)
    }
  })
  console.log(`Model loaded: ${modelId}`)

  const response = await startQVACProvider({ topic })

  console.log(`\nProvider started successfully!`)
  console.log(`Public Key: ${response.publicKey}`)
  console.log(`\nRegister this model with:`)
  console.log(`  hub-admin model add <name> ${topic} ${response.publicKey}`)
  console.log(`\nPress Ctrl+C to stop`)

  process.on('SIGINT', () => {
    console.log('\nProvider stopped')
    process.exit(0)
  })
  process.stdin.resume()
} catch (error) {
  console.error('Failed to start provider:', error)
  process.exit(1)
}
