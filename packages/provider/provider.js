import { startQVACProvider, loadModel, LLAMA_3_2_1B_INST_Q4_0 } from '@qvac/sdk'

const topic = process.argv[2]

if (!topic) {
  console.error('Usage: node provider.js <topic-hex>')
  console.error('Example: node provider.js abc123def456')
  process.exit(1)
}

console.log(`Starting provider...`)
console.log(`Topic: ${topic}`)

try {
  // Load the model so the provider can serve inference requests
  const modelId = await loadModel({
    modelSrc: LLAMA_3_2_1B_INST_Q4_0,
    modelType: 'llm',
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
