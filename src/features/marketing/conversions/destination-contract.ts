import type { ConsentPurpose } from "../constants"
import type { ConversionFact, DeliveryStatus, ExternalAdjustment, Impediment } from "./constants"

/**
 * Contrato dos destinos de conversão (ZC-95), usado por Google Ads (E05), Meta sites e CRM (E06), Click-to-WhatsApp
 * (E07) e Conversion Leads (E10). Independente de provedor; mudança incompatível sobe `CONTRACT_VERSION`.
 *
 * `delivery-request.ts` monta o pedido e cada destino implementa `DestinationConnector`.
 * Nesta entrega só existe o avaliador local (`LOCAL_CONNECTOR`). `validacao_externa` e `transmissao` estão
 * previstos e NÃO são aceitos por nenhum caminho: conectar uma plataforma no futuro não transmite simulações antigas,
 * porque o modo faz parte da chave do processamento.
 */
export const CONTRACT_VERSION = 1

export const DELIVERY_MODES = ["simulacao", "validacao_externa", "transmissao"] as const
export type DeliveryMode = (typeof DELIVERY_MODES)[number]
export const AVAILABLE_MODES = ["simulacao"] as const satisfies readonly DeliveryMode[]

export interface DestinationRef {
    /** Canal (ex.: `simulacao_local`). */
    canal: string
    /** Conexão, conta ou ativo e ação configurada: uma empresa pode ter vários por canal. */
    conexaoId: string | null
    contaId: string | null
    acaoId: string | null
}

export const LOCAL_DESTINATION: DestinationRef = { canal: "simulacao_local", conexaoId: null, contaId: null, acaoId: null }

/** Chave estável do destino na unicidade do processamento. */
export const destinationKey = ({ canal, conexaoId, contaId, acaoId }: DestinationRef) => [canal, conexaoId ?? "", contaId ?? "", acaoId ?? ""].join(":")

export interface ConversionEnvelope {
    versaoContrato: typeof CONTRACT_VERSION
    /** `ocorrenciaId` não muda com nome, regra, destino ou tentativa: é a base da deduplicação externa. */
    identidade: { companyId: string; leadId: string; ocorrenciaId: string; revisao: number }
    evento: { acontecimento: ConversionFact; definicoes: Array<{ definitionId: string; versao: number }>; referencia: string | null }
    momento: { ocorridaEm: Date; fuso: "America/Sao_Paulo" }
    valor: { total: number; moeda: string } | null
    destino: DestinationRef
    /** Canal de aquisição ≠ canal em que a conversão aconteceu. As evidências ficam só no servidor, por referência. */
    origem: { interacaoId: string | null; canalConversao: string }
    ajuste: { tipo: ExternalAdjustment; revisaoAnterior: number | null }
}

/** Sinais que um destino pode exigir. Vão só como disponíveis ou ausentes; o valor nunca entra no contrato. */
export const DESTINATION_SIGNALS = ["contato", "origem_publicitaria"] as const
export type DestinationSignal = (typeof DESTINATION_SIGNALS)[number]

export interface DestinationCapabilities {
    /** Prazo máximo, em dias, entre o fato e o envio; `null` = sem limite. */
    prazoDias: number | null
    sinaisMinimos: readonly DestinationSignal[]
    ajustes: readonly ExternalAdjustment[]
}

/** Autorização que cobre o fato, por referência: sem texto, prova nem dado do contato. */
export interface ConsentReference {
    finalidade: ConsentPurpose
    consentId: string
    manifestadaEm: Date
    validaAte: Date
    politicaVersao: number
}

/** Retrato da ocorrência diante de um destino em `verificadaEm`. Envelhece: antes de repetir ou enviar, peça outro. */
export interface DeliveryAssessment {
    verificadaEm: Date
    elegivel: boolean
    impedimentos: Impediment[]
    consentimentos: ConsentReference[]
    sinaisAusentes: DestinationSignal[]
    prazo: { limiteEm: Date | null; expirado: boolean }
}

export interface DeliveryExecution {
    processamentoId: string
    modo: DeliveryMode
    situacao: DeliveryStatus
    /** Número desta tentativa. */
    tentativa: number
    maxTentativas: number
    historico: Array<{ numero: number; resultado: DeliveryStatus; em: Date }>
}

export interface DeliveryRequest {
    envelope: ConversionEnvelope
    avaliacao: DeliveryAssessment
    execucao: DeliveryExecution
    /**
     * Relê plano, evento, contato, autorizações, sinais e prazo. Obrigatório logo antes de cada transmissão: a avaliação
     * recebida pode ter ficado velha. `null` = a revisão foi cancelada ou substituída: não envie. O simulador dispensa porque avalia e grava na mesma transação.
     */
    revalidar: () => Promise<DeliveryAssessment | null>
}

/** O que cada destino implementa. Recebe só o contrato; nunca os documentos do banco. */
export interface DestinationConnector<Outcome extends DestinationOutcome = DestinationOutcome> {
    destino: DestinationRef
    modo: DeliveryMode
    capacidades: DestinationCapabilities
    processar: (request: DeliveryRequest) => Promise<Outcome>
}

const DAY_MS = 86_400_000

/** Aplica as exigências do destino à elegibilidade da ocorrência: igual para todos. */
export function assessForDestination(
    { prazoDias, sinaisMinimos }: DestinationCapabilities,
    input: { impedimentos: Impediment[]; consentimentos: ConsentReference[]; sinais: readonly DestinationSignal[]; ocorridaEm: Date; now: Date },
): DeliveryAssessment {
    const limiteEm = prazoDias === null ? null : new Date(input.ocorridaEm.getTime() + prazoDias * DAY_MS)
    const expirado = Boolean(limiteEm && limiteEm.getTime() <= input.now.getTime())
    const sinaisAusentes = sinaisMinimos.filter((signal) => !input.sinais.includes(signal))
    return {
        verificadaEm: input.now,
        elegivel: input.impedimentos.length === 0 && sinaisAusentes.length === 0 && !expirado,
        impedimentos: input.impedimentos,
        consentimentos: input.consentimentos,
        sinaisAusentes,
        prazo: { limiteEm, expirado },
    }
}

/** `incerto`: a plataforma pode ter recebido. O conector precisa conferir antes de repetir. */
export type DestinationOutcome =
    | { tipo: "concluido"; situacao: Extract<DeliveryStatus, "simulado" | "bloqueado">; impedimentos: Impediment[] }
    | { tipo: "aguardar"; motivo: string }
    | { tipo: "falha"; definitiva: boolean; motivo: string }
    | { tipo: "incerto"; motivo: string }

/** Único destino disponível: não chama nenhuma plataforma. */
export const LOCAL_CONNECTOR: DestinationConnector<Extract<DestinationOutcome, { tipo: "concluido" }>> = {
    destino: LOCAL_DESTINATION,
    modo: "simulacao",
    capacidades: { prazoDias: null, sinaisMinimos: [], ajustes: ["nenhum", "cancelamento", "substituicao"] },
    processar: async ({ avaliacao }) => ({ tipo: "concluido", situacao: avaliacao.elegivel ? "simulado" : "bloqueado", impedimentos: avaliacao.impedimentos }),
}
