import type { GoogleDeliveryDto } from "../google-ads/types"
import type { ConversionFact, DefinitionStatus, DeliveryStatus, ExternalAdjustment, Impediment, ReferenceKind, RevisionKind, RevisionReason } from "./constants"
import type { ConversionDestinationDto } from "./destinations/meta-whatsapp/types"

export interface ConversionEventDto {
    id: string
    nome: string
    descricao: string
    acontecimento: ConversionFact
    referencia: string | null
    /** Nome atual da coluna ou do tipo; `null` quando não existe mais. */
    referenciaNome: string | null
    ativo: boolean
    situacao: DefinitionStatus
    /** Por que o evento requer atenção ou está indisponível. */
    problema: string | null
    /** Frase da regra configurada. */
    resumo: string
    versao: number
    atualizadoEm: string
    atualizadoPorNome: string | null
}

export interface ConversionEventsDto {
    eventos: ConversionEventDto[]
    sugestoes: Array<{ id: string; nome: string; acontecimento: ConversionFact }>
    /** Motivo de nenhum evento ser processado agora. */
    indisponivel: string | null
}

export interface EventReferenceDto {
    id: string
    nome: string
    disponivel: boolean
    motivo: string | null
}
export type EventOptionsDto = Record<ReferenceKind, EventReferenceDto[]>

export interface ConversionEventVersionDto {
    versao: number
    nome: string
    descricao: string
    /** Chave estável da coluna ou do tipo e o nome que tinha quando a versão foi gravada. */
    referencia: string | null
    referenciaNome: string | null
    resumo: string
    ativo: boolean
    inicio: string
    fim: string | null
    autorNome: string | null
}

export interface ConversionDto {
    id: string
    eventos: Array<{ nome: string; versao: number }>
    acontecimento: ConversionFact
    /** De onde veio o fato, em linguagem comercial. */
    origemFato: string
    ocorridaEm: string
    /** Compromisso: data prevista para a realização. */
    previstaPara: string | null
    /** Ausente para quem não vê cotações. */
    valor?: number | null
    moeda?: string | null
    situacao: DeliveryStatus
    impedimentos: Array<{ codigo: Impediment; texto: string }>
    revisao: number
    /** Situação em cada destino externo (ZC-100); a de cima é a da avaliação local. */
    destinos: ConversionDestinationDto[]
}

export interface ConversionListDto {
    itens: ConversionDto[]
    page: number
    limit: number
    total: number
}

export interface ConversionRevisionDto {
    numero: number
    tipo: RevisionKind
    motivo: RevisionReason
    ocorridaEm: string
    registradaEm: string
    valor?: number | null
    moeda?: string | null
    ajusteExterno: ExternalAdjustment
}

export interface ConversionAttemptDto {
    numero: number
    revisao: number
    resultado: DeliveryStatus
    em: string
    /** Igual ao `id` do destino, quando é de um destino externo. */
    processamentoId: string
}

export interface ConversionDetailDto extends ConversionDto {
    /** Origem publicitária, só com autorização de atribuição válida. */
    origemPublicitaria: string | null
    revisoes: ConversionRevisionDto[]
    tentativas: ConversionAttemptDto[]
    proximaTentativaEm: string | null
    /** Google Ads (ZC-98): um por ação ligada ao marco e modo, com as próprias tentativas. */
    google: GoogleDeliveryDto[]
}

export interface ConversionSimulationDto {
    evento: { id: string; nome: string; resumo: string }
    /** `null` = o fato ainda não aconteceu nesta oportunidade. */
    fato: { ocorridaEm: string; origemFato: string; valor?: number | null; moeda?: string | null } | null
    /** O fato já está no histórico: um novo processamento não o conta outra vez. */
    jaRegistrado: boolean
    /** O fato é de antes de o evento valer: aparece aqui, mas nunca entra no histórico. */
    anteriorAoEvento: boolean
    situacao: "simulado" | "bloqueado" | "pendente" | null
    impedimentos: Array<{ codigo: Impediment; texto: string }>
    origemPublicitaria: string | null
}
