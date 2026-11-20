"use client"

import { useCallback, useEffect, useRef, useState } from "react"

/**
 * Gravação de mensagem de voz em **Ogg Opus** (o WhatsApp não aceita o webm do Chrome), com o
 * encoder WebAssembly do `opus-recorder` em todos os navegadores. Adaptado do `useAudioRecorder`
 * do Smart Desk. Exige contexto seguro (HTTPS ou localhost) para o microfone.
 *
 * O worker vem de `public/vendor/opus-recorder/` (cópia do `dist` da versão instalada do pacote).
 */

export const OPUS_ENCODER_PATH = "/vendor/opus-recorder/encoderWorker.min.js"

export type VoiceRecorderStatus = "idle" | "requesting" | "recording" | "error"

export interface VoiceRecording {
    file: File
    durationSeconds: number
}

type RecorderInstance = import("opus-recorder").default

export function useVoiceRecorder() {
    const [status, setStatus] = useState<VoiceRecorderStatus>("idle")
    const [error, setError] = useState<string | null>(null)
    const [elapsed, setElapsed] = useState(0)
    const [analyser, setAnalyser] = useState<AnalyserNode | null>(null)
    const recorder = useRef<RecorderInstance | null>(null)
    const stream = useRef<MediaStream | null>(null)
    const context = useRef<AudioContext | null>(null)
    const startedAt = useRef(0)
    const timer = useRef<ReturnType<typeof setInterval> | null>(null)
    const resolveStop = useRef<((data: Uint8Array | null) => void) | null>(null)

    const cleanup = useCallback(() => {
        if (timer.current) clearInterval(timer.current)
        timer.current = null
        stream.current?.getTracks().forEach((track) => track.stop())
        stream.current = null
        void context.current?.close().catch(() => undefined)
        context.current = null
        recorder.current = null
        setAnalyser(null)
    }, [])

    useEffect(() => cleanup, [cleanup])

    const start = useCallback(async () => {
        setError(null)
        if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
            setStatus("error")
            setError("Este navegador não permite gravar áudio aqui. Use HTTPS ou anexe um arquivo de áudio.")
            return
        }
        setStatus("requesting")
        try {
            const { default: Recorder } = await import("opus-recorder")
            const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
            const audioContext = new AudioContext()
            const source = audioContext.createMediaStreamSource(media)
            const node = audioContext.createAnalyser()
            node.fftSize = 256
            source.connect(node)
            const instance = new Recorder({ encoderPath: OPUS_ENCODER_PATH, sourceNode: source, numberOfChannels: 1, encoderSampleRate: 48000, encoderApplication: 2048 })
            instance.ondataavailable = (data) => {
                resolveStop.current?.(data instanceof Uint8Array ? data : new Uint8Array(data))
                resolveStop.current = null
            }
            await instance.start()
            stream.current = media
            context.current = audioContext
            recorder.current = instance
            startedAt.current = Date.now()
            setElapsed(0)
            setAnalyser(node)
            setStatus("recording")
            timer.current = setInterval(() => {
                const seconds = Math.floor((Date.now() - startedAt.current) / 1000)
                setElapsed(seconds)
            }, 250)
        } catch (reason) {
            cleanup()
            setStatus("error")
            const denied = reason instanceof DOMException && (reason.name === "NotAllowedError" || reason.name === "SecurityError")
            setError(denied ? "Permita o uso do microfone no navegador para gravar." : "Não foi possível iniciar a gravação.")
        }
    }, [cleanup])

    /** Para e devolve o arquivo `.ogg` (ou `null` se nada foi gravado). */
    const stop = useCallback(async (): Promise<VoiceRecording | null> => {
        const instance = recorder.current
        if (!instance) return null
        const durationSeconds = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000))
        const data = await new Promise<Uint8Array | null>((resolve) => {
            resolveStop.current = resolve
            void instance.stop().catch(() => resolve(null))
            setTimeout(() => resolve(null), 5000)
        })
        cleanup()
        setStatus("idle")
        if (!data?.byteLength) return null
        const buffer = new ArrayBuffer(data.byteLength)
        new Uint8Array(buffer).set(data)
        const file = new File([buffer], `mensagem-de-voz-${Date.now()}.ogg`, { type: "audio/ogg" })
        return { file, durationSeconds }
    }, [cleanup])

    const cancel = useCallback(() => {
        resolveStop.current = null
        void recorder.current?.stop().catch(() => undefined)
        cleanup()
        setStatus("idle")
    }, [cleanup])

    return { status, error, elapsed, analyser, start, stop, cancel, clearError: () => setError(null) }
}
