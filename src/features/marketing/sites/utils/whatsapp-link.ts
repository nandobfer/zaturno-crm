import { extractReferences } from "./whatsapp-reference"

/** Mensagem e endereço do WhatsApp com a referência (ZC-97). O script instalado (`v1.js`) monta do mesmo jeito. */
export function composeMessage(texto: string, codigo: string): string {
    if (extractReferences(texto).codigos.length > 0) return texto
    return texto.trim() ? `${texto}\n\nRef: ${codigo}` : `Ref: ${codigo}`
}

export const whatsappLink = (telefone: string, mensagem: string) => `https://wa.me/${telefone}${mensagem ? `?text=${encodeURIComponent(mensagem)}` : ""}`
