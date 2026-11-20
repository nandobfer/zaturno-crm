"use client"

import { learningApi } from "./learning-api"
import { putBlob } from "../utils/upload"
import { coverFileError } from "../utils/media-validation"

/** Envia a imagem de capa (JPG/PNG até 5 MB): valida, pede o PUT assinado, envia e devolve a chave para confirmar. */
export async function uploadCoverFile(target: { slug: string } | { lessonId: string }, file: File): Promise<string> {
    const invalid = coverFileError(file)
    if (invalid) throw new Error(invalid)
    const { uploadUrl, key } = await learningApi.presignCover(target, file.type, file.size)
    await putBlob(uploadUrl, file, { contentType: file.type })
    return key
}
