import type { ConnectorCapability } from "../constants"

/**
 * Contrato dos painéis da ficha do cliente (ADR 0002): o formato que todo conector com painéis
 * devolve, lido na hora na fonte (nada é gravado no CRM). Módulo puro, usado no servidor e no cliente.
 * `vinculado: false` = o cliente não veio da fonte dona (cadastro/planilha): o cartão explica.
 */

/** Situação da fonte dos clientes para quem usa o CRM (`GET /api/{slug}/clients/source-status`). */
export interface SourceStatusDto {
    /** A fonte dos clientes tem painéis e está pronta para ler. */
    ativo: boolean
    estado: "ok" | "restrito" | "fora"
    mensagem: string | null
    verificadoEm: string | null
    sincronizadoEm: string | null
    falha: { em: string; erro: string } | null
    /** Nome da fonte dona dos clientes, ou `null` sem fonte. */
    fonte: string | null
    /** Conector da fonte dona dos clientes, ou `null` sem fonte. */
    conector: string | null
    /** Legenda dos cartões ("{fonte} · dado de ontem"). */
    legenda: string | null
    /** Painéis ligados pela empresa, na ordem dela (só os que o conector oferece). */
    paineis: ConnectorCapability[]
}

/** Linha do histórico de compras do cliente (item ou serviço de uma nota de venda). */
export interface ClientPurchaseLineDto {
    data: string
    /** Código do local de venda na fonte e o nome da filial do CRM correspondente. */
    loja: string
    filial: string | null
    nota: string
    tipo: "item" | "servico"
    codigo: string
    /** Código do fabricante, quando o item tem. */
    codigoFabricante: string | null
    descricao: string
    quantidade: number
    valor: number
}

export interface ClientPurchasesDto {
    vinculado: boolean
    itens: ClientPurchaseLineDto[]
    nextOffset: number | null
}

export interface ClientPurchaseSummaryDto {
    vinculado: boolean
    /** Janela do resumo, em meses. */
    meses: number
    total: number
    notas: number
    ultimaCompra: string | null
    maisComprados: Array<{ codigo: string; descricao: string; quantidade: number; valor: number; ultima: string }>
}

export interface ClientCreditDto {
    vinculado: boolean
    limite: number | null
    limiteValidoAte: string | null
    /** Situação e bloqueio de crédito na fonte, já com o nome (ex.: "Aprovado", "Crédito suspenso"). */
    situacao: string | null
    bloqueio: string | null
    /** Bloqueio que impede vender a prazo (ex.: crédito suspenso). */
    creditoSuspenso: boolean
    vencidos: { quantidade: number; valor: number; desde: string | null }
    aVencer: { quantidade: number; valor: number; proximo: string | null }
}

export interface ClientFleetDto {
    vinculado: boolean
    /** Veículos de que o cliente é o dono atual. */
    total: number
    /** Por modelo, do maior grupo para o menor; `modelo: null` = não informado (por último). */
    modelos: Array<{ modelo: string | null; quantidade: number; anoMin: number | null; anoMax: number | null }>
}
