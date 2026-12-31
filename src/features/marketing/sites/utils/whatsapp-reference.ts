import { REFERENCE } from "../constants"

/**
 * Referência na mensagem do WhatsApp (ZC-97): `Ref: XXXXXXXXXX`, numa linha própria. O reconhecimento é exato: nada é
 * corrigido, completado nem procurado por semelhança. Todo código emitido tem letra e número, então um número de pedido
 * ("Ref: 1234567890") ou uma palavra nunca é confundido com um.
 */
const CODE = `(?=[A-Z]*\\d)(?=\\d*[A-Z])[${REFERENCE.alfabeto}]{${REFERENCE.tamanho}}`
const LINE = new RegExp(`^[ \\t]*Ref: ?(${CODE})(?=\\s|$)[ \\t]*`, "gm")

export const isReferenceCode = (value: string) => new RegExp(`^${CODE}$`).test(value)

export function extractReferences(text: string): { texto: string; codigos: string[] } {
    const codigos = [...text.matchAll(LINE)].map((match) => match[1]!)
    if (codigos.length === 0) return { texto: text, codigos }
    const texto = text
        .replace(LINE, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    return { texto, codigos: [...new Set(codigos)] }
}

/** 50 bits da impressão viram os 10 caracteres; `null` quando falta letra ou número (quem gera tenta a próxima). */
export function codeFromDigest(digest: Uint8Array): string | null {
    let bits = BigInt(0)
    for (const byte of digest.subarray(0, 7)) bits = (bits << BigInt(8)) | BigInt(byte)
    let code = ""
    for (let i = 0; i < REFERENCE.tamanho; i++) {
        code += REFERENCE.alfabeto[Number(bits & BigInt(31))]
        bits >>= BigInt(5)
    }
    return isReferenceCode(code) ? code : null
}
