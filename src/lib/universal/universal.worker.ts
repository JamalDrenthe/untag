import { inspectUniversalFile, processUniversalFile } from './engine'
import type { EditOperation } from './types'

type WorkerRequest =
  | { operation: 'inspect'; bytes: ArrayBuffer; filename: string }
  | { operation: 'process'; bytes: ArrayBuffer; filename: string; editOp: EditOperation }

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  try {
    const bytes = new Uint8Array(event.data.bytes)
    if (event.data.operation === 'inspect') {
      const result = await inspectUniversalFile(bytes, event.data.filename)
      self.postMessage({ result })
      return
    }
    const processed = await processUniversalFile(bytes, event.data.filename, event.data.editOp)
    const buffer = processed.bytes.buffer.slice(
      processed.bytes.byteOffset,
      processed.bytes.byteOffset + processed.bytes.byteLength,
    )
    self.postMessage({ result: { ...processed, buffer } }, [buffer] as never)
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : 'Universal metadata processing failed.',
    })
  }
}
