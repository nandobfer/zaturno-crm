/**
 * Dimensões (px) de um PNG ou JPEG a partir do arquivo, sem dependência: o PDF desenha a imagem do
 * topo com altura máxima e a proporção original. Formato não reconhecido → `null`.
 */
export function imageSize(data: Buffer): { width: number; height: number } | null {
    // PNG: assinatura de 8 bytes + IHDR (largura e altura em 16..24).
    if (data.length >= 24 && data.readUInt32BE(0) === 0x89504e47) return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) }
    // JPEG: percorre os marcadores até um SOFn (altura em +5, largura em +7).
    if (data.length >= 4 && data[0] === 0xff && data[1] === 0xd8) {
        let offset = 2
        while (offset + 9 < data.length) {
            if (data[offset] !== 0xff) return null
            const marker = data[offset + 1]!
            const length = data.readUInt16BE(offset + 2)
            const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
            if (isSof) return { width: data.readUInt16BE(offset + 7), height: data.readUInt16BE(offset + 5) }
            offset += 2 + length
        }
    }
    return null
}

/**
 * Caixa da imagem no PDF (pt): altura até `maxHeight`, largura até `maxWidth`, mantendo a
 * proporção e nunca ampliando além do tamanho natural (1 px = 0,75 pt).
 */
export function fitImage(size: { width: number; height: number } | null, maxWidth: number, maxHeight: number): { width: number; height: number } {
    if (!size || size.width <= 0 || size.height <= 0) return { width: maxWidth, height: maxHeight }
    const ratio = size.width / size.height
    let height = Math.min(maxHeight, size.height * 0.75)
    let width = height * ratio
    if (width > maxWidth) {
        width = maxWidth
        height = width / ratio
    }
    return { width: Math.round(width * 100) / 100, height: Math.round(height * 100) / 100 }
}
