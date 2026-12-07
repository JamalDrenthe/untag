import { inspectUniversalFile, processUniversalFile } from './engine'
import type { EditOperation, ProcessResult, UniversalInspection } from './types'

interface WorkerProcessPayload extends Omit<ProcessResult, 'bytes'> {
  buffer: ArrayBuffer
}

function runWorker<T>(message: unknown, transfer: Transferable[]): Promise<T> {
  return new Promise((resolve, reject) => {
    if (typeof Worker === 'undefined') {
      reject(new Error('WORKER_UNAVAILABLE'))
      return
    }
    const worker = new Worker(new URL('./universal.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.onmessage = (event: MessageEvent<{ result?: T; error?: string }>) => {
      worker.terminate()
      if (event.data.error) {
        reject(new Error(event.data.error))
      } else {
        resolve(event.data.result as T)
      }
    }
    worker.onerror = (event) => {
      worker.terminate()
      reject(new Error(event.message || 'Universal metadata worker failed.'))
    }
    worker.postMessage(message, transfer)
  })
}

export async function inspectFileInWorker(file: File): Promise<UniversalInspection> {
  const buffer = await file.arrayBuffer()
  try {
    return await runWorker<UniversalInspection>(
      { operation: 'inspect', bytes: buffer, filename: file.name },
      [buffer],
    )
  } catch (err) {
    if (err instanceof Error && err.message === 'WORKER_UNAVAILABLE') {
      const fresh = new Uint8Array(await file.arrayBuffer())
      return inspectUniversalFile(fresh, file.name)
    }
    throw err
  }
}

export async function processFileInWorker(
  file: File,
  editOp: EditOperation,
): Promise<ProcessResult> {
  const buffer = await file.arrayBuffer()
  try {
    const raw = await runWorker<WorkerProcessPayload>(
      { operation: 'process', bytes: buffer, filename: file.name, editOp },
      [buffer],
    )
    return {
      bytes: new Uint8Array(raw.buffer),
      mimeType: raw.mimeType,
      outputFilename: raw.outputFilename,
      before: raw.before,
      after: raw.after,
      report: raw.report,
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'WORKER_UNAVAILABLE') {
      const fresh = new Uint8Array(await file.arrayBuffer())
      return processUniversalFile(fresh, file.name, editOp)
    }
    throw err
  }
}
