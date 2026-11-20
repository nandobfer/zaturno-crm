import type { OfferSituation } from "@/features/offers/constants"
import type { PaymentConditionValueMode, ProductOrigin } from "./constants"
import type { BasePriceRow, PriceSituation } from "./pricing"
import type { CustomFieldValues } from "@/features/custom-fields/types"
import type { StockBranchRef, StockCell } from "@/features/stock/types"
import type { BranchStockWarning } from "@/features/stock/utils/branch-warning"

/** DTOs dos produtos. */

export interface ProductOfferSummary {
    id: string
    nome: string
    situacao: OfferSituation
    preco: number
}

/** Linha de preço (UF a partir de um dia) com a situação calculada no servidor (horário de Brasília). */
export interface ProductPriceDto {
    /** `"*"` = Todas as UFs. */
    uf: string
    /** Dia de início, `yyyy-MM-dd`. */
    vigenteDesde: string
    valores: Record<string, number>
    situacao: PriceSituation
    /** Gravada por importação de tabela de preços (fase 4). */
    importada: boolean
}

export interface ProductDto {
    id: string
    sku: string
    nome: string
    descricao: string
    categoria: string
    unidade: string
    /** Preço base (à vista, Todas as UFs) vigente hoje. */
    preco: number
    precos: ProductPriceDto[]
    /** Preço base (à vista) da UF consultada (`*` na tela do produto) e a próxima mudança dele. */
    precoUf: { uf: string; valor: number | null; propria: boolean; proximo: { vigenteDesde: string; valor: number | null } | null }
    /** Preço base por UF (vigente e agendados; `"*"` = Todas as UFs): desconto nas ofertas por UF. */
    precosBase: BasePriceRow[]
    /** A mesma linha do tempo de cada condição além da base (chave → linhas): parcelas nas ofertas (#267). */
    precosCondicoes: Record<string, BasePriceRow[]>
    origem: { tipo: ProductOrigin; em: string | null }
    /** Campos personalizados que a pessoa vê. */
    campos: CustomFieldValues
    imagemUrl: string | null
    ativo: boolean
    /** Ofertas que contêm o produto (todas as situações). */
    ofertas: number
    /** Melhor oferta vigente (menor preço) para o selo do card. */
    ofertaVigente: ProductOfferSummary | null
    atualizadoEm: string | null
    /** Lista com estoque (issue #116): saldo na "Filial do estoque" escolhida. Ausente = sem estoque na tela. */
    estoque?: StockCell
    /** Seletor da campanha (issue #153, `estoqueFiliais`): disponível somado nas filiais do segmento e o aviso. */
    estoqueCampanha?: { disponivel: number; aviso: BranchStockWarning | null }
}

export interface ProductListResponse {
    items: ProductDto[]
    total: number
    categorias: string[]
    /** UFs com preço próprio em algum produto (opções do "Preço da UF"). */
    ufs: string[]
    /** Com `stock.view` e fonte de estoque: a filial da coluna Disponível e as opções. `null` = sem estoque. */
    estoque: { filialId: string | null; filiais: StockBranchRef[] } | null
    /** Com `estoqueFiliais`, `stock.view` e fonte de estoque; `erro` = o estoque não pôde ser lido. `null` = sem estoque. */
    estoqueCampanha?: { erro: boolean } | null
}

/** Opção leve para busca de produtos (seletores das ofertas). */
export interface ProductOptionDto {
    id: string
    sku: string
    nome: string
    unidade: string
    preco: number
    /** Preço base por UF (vigente e agendados; `"*"` = Todas as UFs): faixa na oferta. */
    precosBase: BasePriceRow[]
    /** A mesma linha do tempo de cada condição além da base: referência das parcelas na oferta (#267). */
    precosCondicoes: Record<string, BasePriceRow[]>
    ativo: boolean
    imagemUrl: string | null
}

/** Condição de pagamento (Configurações › Produtos; colunas dos preços do produto). */
export interface PaymentConditionDto {
    id: string
    chave: string
    rotulo: string
    parcelas: number
    valorInformado: PaymentConditionValueMode
    /** Condição base `a_vista` (preço cheio): sempre a primeira, não arquiva. */
    base: boolean
    arquivado: boolean
}

/** Importação da tabela de preços (ADR 0004, fase 4): classificação de cada linha da prévia. */
export type PriceImportRowStatus = "nova" | "atualizacao" | "sem_alteracao" | "erro"

export interface PriceImportRowDto {
    /** Linha na planilha (como o Excel mostra). */
    linha: number
    sku: string
    descricao: string
    status: PriceImportRowStatus
    /** Motivo do erro (pt-BR). */
    motivo?: string
    /** Alertas que não bloqueiam (ex.: oferta com desconto acima do novo preço). */
    avisos: string[]
    /** Valores que serão gravados por chave de condição: os da planilha (vazio/0 numa parcelada = sem preço) + os mantidos das condições sem coluna. */
    valores: Record<string, number>
    /** Preço da UF que valeria no início da vigência, para comparar; `null` = UF sem preço próprio. */
    anteriores: Record<string, number> | null
}

export interface PriceImportTotals {
    nova: number
    atualizacao: number
    sem_alteracao: number
    erro: number
    avisos: number
}

export interface PriceImportSheetDto {
    nome: string
    /** UF lida do nome da aba (`"*"` = TODAS); `null` = aba ignorada. */
    uf: string | null
    /** Por que a aba foi ignorada. */
    motivo?: string
    /** Chaves das condições encontradas nas colunas, na ordem da empresa. */
    condicoes: string[]
    /** Cabeçalhos que não são SKU/CAI, descrição nem condição (ex.: custo): nunca gravados. */
    colunasIgnoradas: string[]
    /** Condições ativas sem coluna na planilha: mantêm o preço atual da UF (rótulos). */
    condicoesMantidas: string[]
    linhas: PriceImportRowDto[]
    totais: PriceImportTotals
}

export interface PriceImportPreviewDto {
    vigenteDesde: string
    agendada: boolean
    abas: PriceImportSheetDto[]
}

export interface PriceImportResultDto {
    importacaoId: string | null
    ufs: string[]
    gravadas: number
    semAlteracao: number
    recusadas: number
    agendada: boolean
}

export type PriceImportSituation = "aplicada" | "agendada" | "cancelada"

export interface PriceImportHistoryDto {
    id: string
    arquivoNome: string
    /** Dia de início, `yyyy-MM-dd`. */
    vigenteDesde: string
    ufs: string[]
    usuario: string
    criadoEm: string
    totais: { novas: number; atualizadas: number; semAlteracao: number; erros: number }
    situacao: PriceImportSituation
    canceladaEm: string | null
}
