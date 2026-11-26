import type { ClientPurchaseStatusDto } from "@/features/clients/types"
import type { CoverageSituation, PortfolioRequestStatus, PortfolioRequestType } from "./constants"
import type { ReturnSettings } from "./utils/return-rule"
import type { SaleTrialSettings } from "./utils/sale-trial"
import type { TransferOrigin } from "./utils/transfer-summary"

/** DTOs da tela Carteiras e da movimentação da carteira (issue #88). */

/** Selo "Provisório: {nome} até dd/mm". */
export interface CoverageBadgeDto {
    provisorioId: string
    provisorioNome: string
    fim: string
}

export interface PortfoliosClientItemDto {
    id: string
    razaoSocial: string
    nomeFantasia: string | null
    cidade: string
    uf: string
    filialId: string | null
    filialNome: string | null
    vendedorId: string | null
    vendedorNome: string | null
    situacaoCompra: ClientPurchaseStatusDto
    ultimaCompraEm: string | null
    cobertura: CoverageBadgeDto | null
    /** Dias até voltar ao Bolsão, só dentro da janela de aviso. */
    voltaAoBolsaoEm: number | null
    /** "Sem venda: volta ao Bolsão em {n} dias" durante o Prazo para vender cliente do Bolsão (issue #245). */
    semVendaVoltaEm: number | null
    /** Com o filtro "Comprou o produto": a compra mais recente dos produtos escolhidos (dia, quando a fonte informa, e mês). */
    compraProduto?: { produto: string; em: string | null; mes: string } | null
}

export interface PortfoliosClientsResponse {
    items: PortfoliosClientItemDto[]
    total: number
    nextOffset: number | null
    cidades: string[]
    faixaEmRisco: boolean
    devolucaoAtiva: boolean
    podeVerBolsao: boolean
    /** Histórico de compras para o filtro "Comprou o produto": fora do ar (sem fonte ou sem dados) desliga o filtro com o motivo. */
    historicoCompras: { disponivel: boolean; motivo: string | null }
}

export interface TransferPreviewDto {
    selecionados: number
    elegiveis: number
    foraDaFilial: number
    jaDoDestino: number
    foraDoEscopo: number
    origens: TransferOrigin[]
    paraNome: string
    destinoElegivel: boolean
}

export interface PortfolioSellerDto {
    id: string
    nome: string
    filiais: "global" | string[]
}

export interface CoverageDto {
    id: string
    titularId: string
    titularNome: string
    provisorioId: string
    provisorioNome: string
    inicio: string
    fim: string
    situacao: CoverageSituation
    /** Clientes do titular nas filiais que o provisório atende (e os que ficam fora). */
    clientes: number
    foraDaFilial: number
}

export interface CoveragePreviewDto {
    clientes: number
    foraDaFilial: number
}

export interface PortfolioRequestDto {
    id: string
    tipo: PortfolioRequestType
    status: PortfolioRequestStatus
    statusTexto: string
    solicitanteId: string
    solicitanteNome: string
    clientId: string | null
    clienteNome: string | null
    clienteCidade: string | null
    donoAtualNome: string | null
    motivo: string
    quantidade: number | null
    cidades: string[]
    filialIds: string[]
    motivoRecusa: string | null
    decididoPorNome: string | null
    decididoEm: string | null
    clientesRecebidos: number
    criadoEm: string
}

export interface ReturnWarningItemDto {
    clientId: string
    razaoSocial: string
    nomeFantasia: string | null
    cidade: string
    uf: string
    filialNome: string | null
    vendedorId: string | null
    vendedorNome: string | null
    dias: number
}

export interface PendingDto {
    pedidos: PortfolioRequestDto[]
    pertoDoBolsao: ReturnWarningItemDto[]
    pertoDoBolsaoTotal: number
    devolucaoAtiva: boolean
}

export interface MyRequestsDto {
    pedidos: PortfolioRequestDto[]
    /** Já há um "Pedir mais clientes" aguardando (o botão abre só o acompanhamento). */
    aguardandoMais: boolean
}

export type ReturnSettingsDto = ReturnSettings
export type SaleTrialSettingsDto = SaleTrialSettings
