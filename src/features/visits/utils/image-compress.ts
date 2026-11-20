/**
 * Reduz a foto no aparelho antes de guardar/enviar (issue #51): lado maior até 1600 px, JPEG 0,8. Assim a fila
 * sem internet ocupa pouco e o envio é rápido. Sem canvas (ou falha na leitura), devolve o arquivo como está.
 */

const MAX_SIDE = 1600
const QUALITY = 0.8

export async function compressImage(file: Blob): Promise<Blob> {
    if (typeof document === "undefined" || typeof createImageBitmap !== "function") return file
    try {
        const bitmap = await createImageBitmap(file)
        const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
        const canvas = document.createElement("canvas")
        canvas.width = Math.round(bitmap.width * scale)
        canvas.height = Math.round(bitmap.height * scale)
        const context = canvas.getContext("2d")
        if (!context) return file
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        bitmap.close?.()
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY))
        return blob && blob.size < file.size ? blob : file
    } catch {
        return file
    }
}
