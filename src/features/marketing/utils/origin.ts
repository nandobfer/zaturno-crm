import { KNOWN_ORIGIN_CLASSES, type InteractionKind, type OriginClass } from "../constants"
import { isExpired, type ExpiringRecord, type RetentionPolicy } from "./expiration"

/** Metadados estruturados do clique, separados do conteúdo da mensagem. Nunca vão à tela. */
export interface InboundReferral {
    sourceType: string | null
    titulo: string | null
    sourceId: string | null
    ctwaClid: string | null
}

/**
 * Classe da origem só pelos campos estruturados do provedor: nada é deduzido do título nem do `source_id` (opaco), e a
 * ausência de metadados é "desconhecida", nunca orgânica. Anúncio recebido por conta ausente ou diferente da cadastrada
 * (`contaConfirmada: false`) não se confirma.
 */
export function classifyReferral(referral: InboundReferral | null | undefined, options: { compartilhado?: boolean; contaConfirmada?: boolean } = {}): OriginClass {
    if (!referral) return "desconhecida"
    if (referral.sourceType === "ad") {
        if (options.contaConfirmada === false || (!referral.ctwaClid && !referral.sourceId)) return "nao_confirmada"
        return options.compartilhado ? "anunciante_nao_confirmado" : "anuncio_whatsapp"
    }
    if (referral.sourceType === "post") return referral.ctwaClid ? "nao_confirmada" : "publicacao"
    if (referral.sourceType === "organic") return "organica"
    return "nao_confirmada"
}

export const isKnownOrigin = (value: OriginClass) => (KNOWN_ORIGIN_CLASSES as readonly OriginClass[]).includes(value)

/** Uma origem do resumo do lead. Sem `interacaoId`, é só a classe (desconhecida ou restrita). */
export interface OriginSnapshot {
    classificacao: OriginClass
    interacaoId: string | null
    em: Date
    /** Vencimento da interação na jornada e da autorização que a cobre. */
    jornada: ExpiringRecord | null
    autorizacao: ExpiringRecord | null
}

/** A classe que pode aparecer agora: vencida na jornada vira desconhecida; sem autorização válida, restrita. */
export function visibleClass(origin: OriginSnapshot | null | undefined, policy: RetentionPolicy, now: Date): OriginClass {
    if (!origin) return "desconhecida"
    if (!origin.interacaoId) return origin.classificacao
    if (!origin.jornada || isExpired(policy, "retencaoJornada", origin.jornada, now)) return "desconhecida"
    if (!origin.autorizacao || isExpired(policy, "validadeAutorizacao", origin.autorizacao, now)) return "restrita"
    return origin.classificacao
}

export interface JourneyItem {
    id: string
    classificacao: OriginClass
    natureza: InteractionKind
    ocorridaEm: Date
}

/** Horário original; no empate, a ordem do id. */
export function compareInteractions(a: Pick<JourneyItem, "id" | "ocorridaEm">, b: Pick<JourneyItem, "id" | "ocorridaEm">): number {
    return a.ocorridaEm.getTime() - b.ocorridaEm.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

/** Aquisição, primeira e última origens entre as interações disponíveis. Interação posterior nunca vira aquisição. */
export function summarizeJourney<T extends JourneyItem>(items: readonly T[]): { aquisicao: T | null; primeira: T | null; ultima: T | null } {
    const sorted = [...items].sort(compareInteractions)
    const known = sorted.filter((item) => isKnownOrigin(item.classificacao))
    return { aquisicao: sorted.find((item) => item.natureza === "aquisicao") ?? null, primeira: known[0] ?? null, ultima: known.at(-1) ?? null }
}
