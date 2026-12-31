import type { OriginClass } from "../../../constants"
import type { Impediment } from "../../constants"
import type { ConversionEnvelope, DeliveryAssessment } from "../../destination-contract"
import type { ConnectionMode, EvidenceChannel, MetaEvent } from "./constants"
import { hasValidValue } from "./payload"

/** Regras próprias dos anúncios Click-to-WhatsApp (ZC-100), somadas às da ocorrência. Puro: vale igual na simulação e no envio. */

export interface ResolvedInteraction {
    classificacao: OriginClass
    /** Mesma oportunidade (ou absorvida por ela), contato, conversa e número da comprovação. */
    corresponde: boolean
    ocorridaEm: Date
}

/** `sem_clique` = a Meta não mandou o identificador; `indisponivel` = venceu, foi eliminado ou não pôde ser lido. `anuncio` = veio o id do anúncio, que comprova a conta. */
export type ClickState = { estado: "ok"; wabaId: string | null; phoneNumberId: string | null; anuncio: boolean } | { estado: "sem_clique" | "indisponivel" }

export interface MetaCase {
    modo: "simulacao" | "transmissao"
    eventoMeta: MetaEvent
    ocorridaEm: Date
    valor: ConversionEnvelope["valor"]
    vinculo: { modo: ConnectionMode; atencao: boolean; whatsappNumberId: string; wabaId: string } | null
    numero: { ativo: boolean; wabaId: string; phoneNumberId: string } | null
    comprovacao: { canal: EvidenceChannel; numeroId: string | null; canalNumero: "meta" | "web" | null; mensagemValida: boolean } | null
    interacao: ResolvedInteraction | null
    clique: ClickState
}

const ORIGIN_IMPEDIMENT: Partial<Record<OriginClass, Impediment>> = { anunciante_nao_confirmado: "vinculo_inconclusivo" }

export function assessMetaCase(input: MetaCase): Impediment[] {
    const { vinculo, numero, comprovacao, interacao, clique } = input
    const impediments: Impediment[] = []
    if (!vinculo || vinculo.atencao) impediments.push("vinculo_atencao")
    if (input.modo === "transmissao" && vinculo && vinculo.modo !== "transmissao" && !vinculo.atencao) impediments.push("vinculo_pausado")
    if (vinculo && !numero?.ativo) impediments.push("numero_indisponivel")
    else if (vinculo && numero && numero.wabaId !== vinculo.wabaId) impediments.push("conta_divergente")
    if (input.eventoMeta === "Purchase" && !hasValidValue(input.valor)) impediments.push("valor_ausente")
    return [...new Set([...impediments, ...proofImpediments(vinculo, numero, comprovacao, interacao, clique, input.ocorridaEm)])]
}

function proofImpediments(vinculo: MetaCase["vinculo"], numero: MetaCase["numero"], comprovacao: MetaCase["comprovacao"], interacao: MetaCase["interacao"], clique: ClickState, ocorridaEm: Date): Impediment[] {
    if (!comprovacao) return ["sem_comprovacao"]
    if (comprovacao.canal !== "whatsapp") return ["outro_canal"]
    if (comprovacao.canalNumero === "web") return ["canal_incompativel"]
    if (vinculo && comprovacao.numeroId !== vinculo.whatsappNumberId) return ["numero_divergente"]
    if (!interacao) return ["evidencia_indisponivel"]
    if (!interacao.corresponde || interacao.ocorridaEm.getTime() > ocorridaEm.getTime()) return ["interacao_divergente"]
    if (!comprovacao.mensagemValida) return ["mensagem_divergente"]
    if (interacao.classificacao !== "anuncio_whatsapp") return [ORIGIN_IMPEDIMENT[interacao.classificacao] ?? "origem_incompativel"]
    if (clique.estado === "sem_clique") return ["clique_ausente"]
    if (clique.estado === "indisponivel") return ["evidencia_indisponivel"]
    // A conta que recebeu o clique, a do vínculo e a do número precisam ser a mesma.
    if (vinculo && (clique.wabaId !== vinculo.wabaId || (numero && clique.phoneNumberId !== numero.phoneNumberId))) return ["conta_divergente"]
    if (!clique.anuncio) return ["anunciante_nao_comprovado"]
    return []
}

export type MetaStanding = "elegivel" | "aguardando" | "bloqueado" | "expirado"

/** Só a falta de comprovação deixa aguardando; qualquer outro impedimento bloqueia, e o prazo encerra. */
export function standingOf({ impedimentos, prazo }: Pick<DeliveryAssessment, "impedimentos" | "prazo">): MetaStanding {
    if (prazo.expirado) return "expirado"
    if (impedimentos.length === 0) return "elegivel"
    return impedimentos.every((item) => item === "sem_comprovacao") ? "aguardando" : "bloqueado"
}
