/** Tipos mínimos de `opus-recorder` (sem tipos publicados). Encoder Ogg Opus em WebAssembly. */
declare module "opus-recorder" {
    interface RecorderConfig {
        encoderPath?: string
        encoderSampleRate?: 8000 | 12000 | 16000 | 24000 | 48000
        encoderApplication?: 2048 | 2049 | 2051
        numberOfChannels?: number
        sourceNode?: MediaStreamAudioSourceNode
        streamPages?: boolean
        maxFramesPerPage?: number
        mediaTrackConstraints?: boolean | MediaTrackConstraints
    }

    export default class Recorder {
        constructor(config?: RecorderConfig)
        static isRecordingSupported(): boolean
        start(): Promise<void>
        stop(): Promise<void>
        close(): Promise<void>
        encodedSamplePosition: number
        ondataavailable: (data: ArrayBuffer | Uint8Array) => void
        onstop: () => void
        onstart: () => void
    }
}
