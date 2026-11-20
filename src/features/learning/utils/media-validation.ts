import { COVER_MIMES, MAX_COVER_BYTES, MAX_VIDEO_BYTES, MSG, VIDEO_MIME } from "../constants"

/** Validação dos arquivos no navegador (o servidor repete). Devolve a mensagem de erro ou `null`. */

export function videoFileError(file: Pick<File, "type" | "size" | "name">): string | null {
    const isMp4 = file.type === VIDEO_MIME || (!file.type && /\.mp4$/i.test(file.name))
    if (!isMp4 || file.size <= 0 || file.size > MAX_VIDEO_BYTES) return MSG.videoInvalid
    return null
}

export function coverFileError(file: Pick<File, "type" | "size">): string | null {
    if (!(COVER_MIMES as readonly string[]).includes(file.type) || file.size <= 0 || file.size > MAX_COVER_BYTES) return MSG.coverInvalid
    return null
}
