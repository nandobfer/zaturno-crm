import type { ConsentPurpose } from "../constants"
import type { ConversionFact, DeliveryStatus, ExternalAdjustment, Impediment } from "./constants"

/**
 * Contrato dos destinos de conversão (ZC-95), usado por Google Ads (E05), Meta sites e CRM (E06), Click-to-WhatsApp
 * (E07) e Conversion Leads (E10). Independente de provedor; mudança incompatível sobe `CONTRACT_VERSION`.
 *
 * `delivery-request.ts` monta o pedido e cada destino implementa `DestinationConnector`: o avaliador local
 * (`LOCAL_CONNECTOR`), a Meta Ads — WhatsApp (`destinations/meta-whatsapp`) e a Meta Ads (`destinations/meta-web`). O Google
 * Ads envia em lote e tem a própria rotina (`src/features/marketing/google-ads`), sobre a mesma avaliação e o mesmo
 * envelope. O modo faz parte da chave do processamento: ativar uma plataforma não transmite simulações antigas. Versão 2:
 * `origem` separa o caminho do registro no CRM do canal comprovado da conversão. Versão 3 (ZC-99): `canalConversao` cobre
 * o site e os canais fora do WhatsApp.
 */
export const CONTRACT_VERSION = 3

/** Onde a conversão comprovadamente aconteceu. `site` só vale para um formulário recebido. */
export const CONVERSION_CHANNELS = ["whatsapp", "site", "telefone", "loja", "email", "automatico", "outro"] as const
export type ConversionChannel = (typeof CONVERSION_CHANNELS)[number]

export const DELIVERY_MODES = ["simulacao", "validacao_externa", "transmissao"] as const
export type DeliveryMode = (typeof DELIVERY_MODES)[number]

/** Resultados positivos de cada modo. Na transmissão: enviado à plataforma, aceito, processado e atribuído a um anúncio. */
export const MODE_RESULTS = {
    simulacao: ["simulado"],
    validacao_externa: ["validado"],
    transmissao: ["enviado", "aceito", "processando", "processado", "processado_avisos", "atribuido"],
} as const satisfies Record<DeliveryMode, readonly DeliveryStatus[]>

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
    /**
     * `caminhoRegistro` é como o fato entrou no CRM (arrastar, card…); `canalConversao`, onde ele comprovadamente
     * aconteceu (`null` = sem comprovação). As evidências ficam só no servidor, por referência.
     */
    origem: { interacaoId: string | null; caminhoRegistro: string; canalConversao: ConversionChannel | null }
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
    /** Tentativas desta revisão neste destino, em todos os modos; `numero` conta dentro do modo. */
    historico: Array<{ modo: DeliveryMode; numero: number; resultado: DeliveryStatus; em: Date }>
}

/** Dados e avaliação lidos juntos: um nunca vale com o outro de outra leitura. */
export interface DeliverySnapshot {
    envelope: ConversionEnvelope
    avaliacao: DeliveryAssessment
}

export interface DeliveryRequest extends DeliverySnapshot {
    execucao: DeliveryExecution
    /**
     * Relê plano, evento, contato, autorizações, sinais, origem e prazo. Obrigatório logo antes de cada transmissão, que
     * usa o `envelope` devolvido aqui e descarta o recebido. `null` = a revisão foi cancelada ou substituída: não envie.
     * O simulador dispensa porque avalia e grava na mesma transação.
     */
    revalidar: () => Promise<DeliverySnapshot | null>
}

/** O que cada destino implementa. Recebe só o contrato; nunca os documentos do banco. */
export interface DestinationConnector<Mode extends DeliveryMode = DeliveryMode, Outcome extends DestinationOutcome<Mode> = DestinationOutcome<Mode>> {
    destino: DestinationRef
    modo: Mode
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

/** Conclusão com o resultado próprio do modo: uma transmissão nunca se registra como simulação, nem o contrário. */
export type CompletedOutcome<Mode extends DeliveryMode = DeliveryMode> = Mode extends DeliveryMode
    ? { tipo: "concluido"; modo: Mode; situacao: (typeof MODE_RESULTS)[Mode][number] | "bloqueado"; impedimentos: Impediment[]; /** Aviso de um aceite, por categoria fixa. */ motivo?: string }
    : never

/** `incerto`: a plataforma pode ter recebido. O conector precisa conferir antes de repetir. */
export type DestinationOutcome<Mode extends DeliveryMode = DeliveryMode> =
    | CompletedOutcome<Mode>
    | { tipo: "suspenso"; situacao: "aguardando" | "expirado"; impedimentos: Impediment[] }
    | { tipo: "aguardar"; motivo: string }
    | { tipo: "falha"; definitiva: boolean; motivo: string; esperarMs?: number | null }
    | { tipo: "incerto"; motivo: string }

/** Avaliador local: não chama nenhuma plataforma. */
export const LOCAL_CONNECTOR: DestinationConnector<"simulacao", CompletedOutcome<"simulacao">> = {
    destino: LOCAL_DESTINATION,
    modo: "simulacao",
    capacidades: { prazoDias: null, sinaisMinimos: [], ajustes: ["nenhum", "cancelamento", "substituicao"] },
    processar: async ({ avaliacao }) => ({ tipo: "concluido", modo: "simulacao", situacao: avaliacao.elegivel ? "simulado" : "bloqueado", impedimentos: avaliacao.impedimentos }),
}
