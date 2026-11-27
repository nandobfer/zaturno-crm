import type { SendOrigin, SpendAction } from "./constants"

/** DTOs dos custos do WhatsApp (ZC-45). Valores em reais (até 4 casas nos preços, 2 nos limites). */

export interface PricingHistoryEntryDto {
    valor: number | null
    vigenteDesde: string
    criadoEm: string
}

export interface PricingRowDto {
    item: string
    rotulo: string
    /** Categoria da lista da Meta (R4); `false` = vista nos envios ou na Meta, fora da lista conhecida. */
    conhecida: boolean
    /** Valor que vale hoje (`null` = "Sem preço definido"). */
    valor: number | null
    vigenteDesde: string | null
    /** Vigências futuras já gravadas. */
    proximas: PricingHistoryEntryDto[]
    historico: PricingHistoryEntryDto[]
}

export interface PricingTableDto {
    pais: "BR"
    moeda: "BRL"
    linhas: PricingRowDto[]
    franquia: PricingRowDto
}

export interface CostOriginRowDto {
    origem: SendOrigin
    rotulo: string
    mensagens: number
    gratuitas: number
    /** Texto livre na franquia ainda sem a cobrança informada pela Meta. */
    aConfirmar: number
    custo: number
}

export interface CostCategoryRowDto {
    chave: string
    rotulo: string
    mensagens: number
    custo: number
}

export type SpendLevel = "ok" | "atencao" | "critico" | "atingido"

export interface SpendLimitStateDto {
    escopo: "empresa" | "numero"
    numeroId: string | null
    numeroTitulo: string | null
    consumo: number
    limites: { plano: number | null; empresa: number | null; numero: number | null }
    /** Menor limite que vale (`null` = sem limite). */
    vigente: { valor: number; origem: "plano" | "empresa" | "numero" } | null
    percent: number | null
    nivel: SpendLevel
    atingido: boolean
    excedido: number
    /** Comportamento configurado neste limite (empresa ou número). */
    aoAtingir: SpendAction
    /** O que vale agora (o mais rígido entre os limites atingidos; o do plano é sempre "Bloquear todos os envios"). */
    acaoEfetiva: SpendAction
}

export interface SpendOverviewDto {
    ciclo: { inicio: string; fim: string }
    plano: { nome: string | null; limite: number | null }
    empresa: SpendLimitStateDto
    numeros: SpendLimitStateDto[]
    /** Consumo do ciclo de cada número (id → R$), com ou sem limite próprio. */
    consumoPorNumero: Record<string, number>
    limiares: { aviso: number; critico: number }
}

export interface WhatsAppCostsDto {
    periodo: { inicio: string; fim: string }
    numeroId: string | null
    estimado: {
        custo: number
        cobraveis: number
        gratuitas: number
        aConfirmar: number
        semPreco: number
    }
    porOrigem: CostOriginRowDto[]
    porCategoria: CostCategoryRowDto[]
    /** Envios registrados a partir desta data (o período começa antes: nota na tela). */
    registroDesde: string | null
    limites: SpendOverviewDto
    podeEditar: boolean
}

export interface RealCostDto {
    disponivel: boolean
    custo: number | null
    moeda: string
    /** Motivo quando o custo não está disponível. */
    motivo: string | null
    avisos: string[]
    parcial: boolean
    compartilhado: boolean
    consultadoEm: string
    /** Conciliação com o registro de envios (ZC-62); `null` quando o custo real não está disponível. */
    conciliacao: RealCostReconciliationDto | null
}

export interface RealCostReconciliationDto {
    /** Cobrado pela Meta e fora do registro do Zaturno (antes do registro, por fora do Zaturno ou sem entrega confirmada). */
    foraDoRegistro: { mensagens: number; custo: number }
    /** Estimadas como cobráveis e informadas pela Meta com custo 0. */
    naoCobradas: { mensagens: number }
    /** Custo real por categoria (rateado no número compartilhado). */
    porCategoria: CostCategoryRowDto[]
    /** Início do registro de envios da empresa. */
    registroDesde: string | null
}
