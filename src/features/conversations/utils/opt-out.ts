/**
 * Detector de descadastro (FR-039) e de questionamento de consentimento (FR-040), aplicado ANTES
 * de qualquer outra regra no inbound. Puro e determinístico (sem IA — FR-044).
 *
 * - Frases de descadastro em qualquer ponto da mensagem ("não quero receber", "tira meu número").
 * - Palavras-chave (sair, pare, descadastrar, cancelar…) quando são a mensagem inteira ou a frase
 *   dominante (mensagem curta), sem objeto de negócio ("cancelar o pedido" não é descadastro).
 * - "Não tenho interesse" só é descadastro FORA de conversa de preço (cotação aberta ou pergunta
 *   de preço recente).
 * - Consentimento ("onde pegou meu número") → descadastro + resposta com a origem do contato.
 */

export type OptOutKind = "opt_out" | "consentimento"

export interface OptOutContext {
    /** Conversa de preço: cotação aberta ou pergunta de preço nas últimas mensagens. */
    priceContext?: boolean
}

export function normalizeMessage(text: string): string {
    return text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
}

const CONSENT_PHRASES = [
    "onde pegou meu numero",
    "onde conseguiu meu numero",
    "onde voce pegou meu numero",
    "onde voces pegaram meu numero",
    "onde arrumou meu numero",
    "quem te passou meu numero",
    "quem passou meu numero",
    "quem deu meu numero",
    "como conseguiu meu numero",
    "como voce tem meu numero",
    "como voces tem meu numero",
    "como conseguiram meu numero",
    "de onde tirou meu numero",
    "de onde voces tiraram meu numero",
]

const OPT_OUT_PHRASES = [
    "nao quero receber",
    "nao quero mais receber",
    "nao quero mais mensagens",
    "nao quero mais mensagem",
    "tira meu numero",
    "tire meu numero",
    "tirem meu numero",
    "remove meu numero",
    "remova meu numero",
    "removam meu numero",
    "apaga meu numero",
    "me tira da lista",
    "me tire da lista",
    "me remove da lista",
    "me remova da lista",
    "me descadastra",
    "me descadastre",
    "quero me descadastrar",
    "para de mandar",
    "pare de mandar",
    "parem de mandar",
    "para de me mandar",
    "pare de me mandar",
    "nao me mande mais",
    "nao mande mais",
    "nao me envie mais",
    "cancelar inscricao",
    "cancela minha inscricao",
]

const KEYWORDS = new Set(["sair", "pare", "parar", "descadastrar", "descadastro", "descadastre", "cancelar", "cancela", "stop", "remover", "chega"])
const BUSINESS_OBJECTS = /\b(pedido|pedidos|cotacao|orcamento|compra|reuniao|visita|entrega|nota|boleto|item|itens)\b/
const MAX_DOMINANT_WORDS = 4

const NO_INTEREST = /\b(nao tenho (mais )?interesse|sem interesse|nao me interessa)\b/

export function detectOptOut(text: string | null | undefined, context: OptOutContext = {}): OptOutKind | null {
    if (!text) return null
    const normalized = normalizeMessage(text)
    if (!normalized) return null

    if (CONSENT_PHRASES.some((phrase) => normalized.includes(phrase))) return "consentimento"
    if (OPT_OUT_PHRASES.some((phrase) => normalized.includes(phrase))) return "opt_out"

    const words = normalized.split(" ")
    // "para" é ambíguo ("para quando?"): só vale como mensagem inteira.
    if (normalized === "para") return "opt_out"
    if (words.length <= MAX_DOMINANT_WORDS && words.some((word) => KEYWORDS.has(word)) && !BUSINESS_OBJECTS.test(normalized)) return "opt_out"

    if (NO_INTEREST.test(normalized) && !context.priceContext) return "opt_out"
    return null
}

/** Pergunta de preço recente (usada para montar `priceContext`). */
export function looksLikePriceQuestion(text: string | null | undefined): boolean {
    if (!text) return false
    return /\b(preco|valor|quanto custa|quanto fica|quanto sai|orcamento|cotacao|desconto|condicao|prazo de pagamento)\b/.test(normalizeMessage(text))
}

export const OPT_OUT_CONFIRMATION =
    "Pronto! Você não receberá mais mensagens nossas por aqui. Se quiser voltar a receber, é só nos avisar."

export function consentReply(origem: string | null): string {
    const source = origem ? `Seu contato entrou na nossa campanha "${origem}", a partir do nosso cadastro de clientes.` : "Seu contato está no nosso cadastro de clientes."
    return `${source} Já removemos seu número e você não receberá mais mensagens nossas por aqui.`
}
