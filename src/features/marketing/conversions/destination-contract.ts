import type { ConversionFact, DeliveryStatus, ExternalAdjustment, Impediment } from "./constants"

/**
 * Contrato dos destinos de conversão (ZC-95), usado por Google Ads (E05), Meta sites e CRM (E06), Click-to-WhatsApp
 * (E07) e Conversion Leads (E10). Independente de provedor; mudança incompatível sobe `CONTRACT_VERSION`.
 *
 * Nesta entrega só existe o avaliador local (`conversion-simulator.ts`). `validacao_externa` e `transmissao` estão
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

export interface DestinationCapabilities {
    /** Prazo máximo, em dias, entre o fato e o envio; `null` = sem limite. */
    prazoDias: number | null
    sinaisMinimos: readonly string[]
    ajustes: readonly ExternalAdjustment[]
}

/** `incerto`: a plataforma pode ter recebido. O conector precisa conferir antes de repetir. */
export type DestinationOutcome =
    | { tipo: "concluido"; situacao: Extract<DeliveryStatus, "simulado" | "bloqueado">; impedimentos: Impediment[] }
    | { tipo: "aguardar"; motivo: string }
    | { tipo: "falha"; definitiva: boolean; motivo: string }
    | { tipo: "incerto"; motivo: string }
