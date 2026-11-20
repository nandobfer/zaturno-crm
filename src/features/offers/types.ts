import type { OfferSituation } from "./constants"
import type { OfferLine } from "./lines"
import type { BasePriceRow } from "./pricing"

/** DTOs das ofertas. */

export interface OfferItemDto {
    /** Id do item na oferta (as cotações guardam `offerItemId`). */
    id: string
    productId: string
    sku: string
    nome: string
    unidade: string
    imagemUrl: string | null
    produtoAtivo: boolean
    /** Preço atual do produto (cheio) em "Todas as UFs". */
    precoCheio: number
    /** Preço base por UF (vigente e agendados; `"*"` = Todas as UFs): faixa e mudanças por UF (`offerUfPrices`). */
    precosBase: BasePriceRow[]
    /** Linha do tempo de cada condição além da base (chave → linhas): referência das parcelas (#267). */
    precosCondicoes: Record<string, BasePriceRow[]>
    /** Linhas de preço do produto na oferta ("Todas as UFs" primeiro; ofertas antigas: a do desconto). */
    linhas: OfferLine[]
    /** Preço de "Todas as UFs" com o desconto da linha dela (sobre `precoCheio`). */
    preco: number
}

export interface OfferCampaignRef {
    id: string
    codigo: string
    nome: string
    status: string
}

export interface OfferDto {
    id: string
    codigo: string
    nome: string
    descricao: string
    ativa: boolean
    situacao: OfferSituation
    /** `fim: null` = vigência indeterminada. */
    vigencia: { inicio: string; fim: string | null }
    /** Vigência em dias (`yyyy-MM-dd`, horário de Brasília) para os formulários; `fim: ""` = indeterminada. */
    vigenciaDias: { inicio: string; fim: string; indeterminada: boolean }
    filiais: "todas" | Array<{ id: string; nome: string }>
    /** UFs das filiais da oferta (as do preço); vazio = empresa sem filiais (Todas as UFs). */
    ufs: string[]
    itens: OfferItemDto[]
    campanhasVinculadas: OfferCampaignRef[]
    /** Campanha aguardando aprovação, agendada ou em disparo: itens, preços e vigência travados. */
    travada: boolean
}

/** Ofertas cotáveis na filial da venda, com o preço de cada item já na UF dela. */
export interface QuotableOffersDto {
    /** Filial da venda resolvida (padrão: a do cliente); `null` = sem filial (Todas as UFs). */
    filialVenda: { id: string; nome: string; uf: string } | null
    ofertas: OfferDto[]
}

export interface OfferListResponse {
    items: OfferDto[]
    total: number
}

/** Oferta vista pela tela do produto: cabeçalho + o item DESTE produto e quantos outros há. */
export interface ProductOfferDto {
    id: string
    codigo: string
    nome: string
    ativa: boolean
    situacao: OfferSituation
    vigencia: { inicio: string; fim: string | null }
    filiais: "todas" | Array<{ id: string; nome: string }>
    /** UFs das filiais da oferta (as do preço); vazio = empresa sem filiais (Todas as UFs). */
    ufs: string[]
    travada: boolean
    item: OfferItemDto
    outrosProdutos: number
}
