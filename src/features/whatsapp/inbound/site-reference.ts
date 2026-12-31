import { extractReferences } from "@/features/marketing/sites/utils/whatsapp-reference"
import type { NormalizedInbound } from "./normalizer"

/** Texto da mensagem que só trazia a referência. */
export const REFERENCE_ONLY_TEXT = "Contato pelo site"

/**
 * Tira a referência do site (ZC-97) do que vira conversa: daqui em diante, prévia, descadastro, campanhas e agentes só veem
 * o texto da pessoa. Vale para o recebimento ao vivo, o histórico importado e os ecos; só o primeiro usa `referencias`.
 */
export function separateReference(inbound: NormalizedInbound): NormalizedInbound {
    const { conteudo, tipo } = inbound
    if ((tipo !== "text" && tipo !== "media") || !conteudo.texto) return inbound
    const { texto, codigos } = extractReferences(conteudo.texto)
    if (codigos.length === 0) return inbound
    if (tipo === "text") return { ...inbound, conteudo: { ...conteudo, texto: texto || REFERENCE_ONLY_TEXT }, optOutText: texto || null, referencias: codigos }
    const { texto: _texto, midia, ...rest } = conteudo
    const { caption: _caption, ...file } = midia ?? ({} as NonNullable<typeof midia>)
    return { ...inbound, conteudo: { ...rest, ...(texto ? { texto } : {}), ...(midia ? { midia: { ...file, ...(texto ? { caption: texto } : {}) } } : {}) }, referencias: codigos }
}
