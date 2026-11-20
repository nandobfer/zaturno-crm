import { MSG } from "../constants"

export interface VideoMetadata {
    duracaoSegundos: number
    /** Quadro tirado do vídeo (JPEG), ou `null` quando o navegador não conseguiu desenhar. */
    quadro: Blob | null
}

/**
 * Lê a duração e tira um quadro do vídeo no navegador. Vídeo que o navegador não decodifica (sem
 * `loadedmetadata` ou com duração inválida) recusa com "Não foi possível ler este vídeo".
 */
export function readVideoMetadata(file: File, timeoutMs = 15000): Promise<VideoMetadata> {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file)
        const video = document.createElement("video")
        video.preload = "metadata"
        video.muted = true
        video.playsInline = true
        let settled = false
        const finish = (fn: () => void) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            video.removeAttribute("src")
            video.load()
            URL.revokeObjectURL(url)
            fn()
        }
        const fail = () => finish(() => reject(new Error(MSG.videoUnreadable)))
        const timer = setTimeout(fail, timeoutMs)

        video.onerror = fail
        video.onloadedmetadata = () => {
            const duration = video.duration
            if (!Number.isFinite(duration) || duration <= 0) return fail()
            video.onseeked = () => {
                const quadro = captureFrame(video)
                quadro.then((blob) => finish(() => resolve({ duracaoSegundos: Math.round(duration * 100) / 100, quadro: blob })))
            }
            video.currentTime = Math.min(1, duration / 2)
        }
        video.src = url
    })
}

function captureFrame(video: HTMLVideoElement): Promise<Blob | null> {
    return new Promise((resolve) => {
        try {
            const canvas = document.createElement("canvas")
            const scale = Math.min(1, 1280 / (video.videoWidth || 1280))
            canvas.width = Math.max(1, Math.round((video.videoWidth || 1280) * scale))
            canvas.height = Math.max(1, Math.round((video.videoHeight || 720) * scale))
            const context = canvas.getContext("2d")
            if (!context) return resolve(null)
            context.drawImage(video, 0, 0, canvas.width, canvas.height)
            canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.85)
        } catch {
            resolve(null)
        }
    })
}
