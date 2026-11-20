/** PUT de um arquivo (ou parte) numa URL assinada, com progresso e cancelamento. Devolve o ETag da resposta. */

export class UploadAbortedError extends Error {
    constructor() {
        super("Envio cancelado")
        this.name = "UploadAbortedError"
    }
}

export function putBlob(url: string, body: Blob, options: { contentType?: string; onProgress?: (loaded: number) => void; signal?: AbortSignal } = {}): Promise<string | null> {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open("PUT", url)
        if (options.contentType) xhr.setRequestHeader("Content-Type", options.contentType)
        xhr.upload.onprogress = (event) => options.onProgress?.(event.loaded)
        xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.getResponseHeader("ETag"))
            else reject(new Error(`Falha no envio (${xhr.status})`))
        }
        xhr.onerror = () => reject(new Error("Falha de rede no envio"))
        xhr.onabort = () => reject(new UploadAbortedError())
        const onAbort = () => xhr.abort()
        if (options.signal) {
            if (options.signal.aborted) return reject(new UploadAbortedError())
            options.signal.addEventListener("abort", onAbort, { once: true })
        }
        xhr.send(body)
    })
}
