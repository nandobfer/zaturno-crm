import type { ConnectorId } from "@/features/data-sources/constants"
import type { AgentStockAnswer, StockStatus } from "./constants"

/** Filial como as telas de estoque mostram. */
export interface StockBranchRef {
    id: string
    codigo: string
    nome: string
}

/** Saldo de um produto numa filial, com a situação calculada. Sem saldo: quantidades `null` e "Sem informação". */
export interface StockCell {
    filialId: string
    disponivel: number | null
    reservado: number | null
    emTransito: number | null
    /** `AAAA-MM-DD`. */
    previsaoChegada: string | null
    estoqueMinimo: number | null
    atualizadoEm: string | null
    situacao: StockStatus
    desatualizado: boolean
}

export interface ProductStockRow {
    productId: string
    sku: string
    nome: string
    categoria: string
    unidade: string
    /** Na mesma ordem de `filiais` da resposta. */
    saldos: StockCell[]
}

/** A empresa usa estoque? (fonte escolhida em Configurações › Fontes de dados). */
export interface StockSettingsDto {
    ativo: boolean
    fonte: { nome: string; conector: ConnectorId } | null
}

/** Tela Estoque: uma linha por produto e as filiais lado a lado. */
export interface StockMatrixDto {
    ativo: boolean
    /** Colunas (as filiais filtradas, ou todas). */
    filiais: StockBranchRef[]
    /** Todas as filiais ativas (opções do filtro). */
    todasFiliais: StockBranchRef[]
    items: ProductStockRow[]
    categorias: string[]
    total: number
}

/** Estoque de produtos em todas as filiais (ficha, cotação, Consultar estoque, ofertas e campanhas). */
export interface StockLookupDto {
    ativo: boolean
    /** Filial do cliente primeiro (quando informado), depois as demais pelo nome. */
    filiais: StockBranchRef[]
    clienteFilialId: string | null
    items: ProductStockRow[]
}

/** Saldo de cada produto numa filial (lista de produtos). */
export interface BranchStockDto {
    ativo: boolean
    filialId: string | null
    saldos: Record<string, StockCell>
}

/** O que o Agente Vendedor pode afirmar de um produto na filial do cliente (nunca a quantidade). */
export interface AgentStockItem {
    id: string
    nome: string
    resposta: AgentStockAnswer
}
