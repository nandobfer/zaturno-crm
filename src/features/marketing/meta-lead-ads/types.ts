import type { ConsentPurpose } from "../constants"
import type { Distribution, FallbackDistribution, PageState, ReceiptState } from "./constants"

export interface LeadAdsLoginConfigDto {
    disponivel: boolean
    appId: string | null
    configId: string | null
    sdkVersion: string
    motivo: string | null
}

export interface MetaPageDto {
    id: string
    nome: string
    estado: PageState
    estadoLabel: string
    problema: string | null
    verificadaEm: string | null
    formularios: number
    formulariosAtivos: number
}

export interface LeadAdsOverviewDto {
    /** Tem a permissão e alcança todas as filiais e carteiras. */
    podeConfigurar: boolean
    /** Canais em que as mudanças dos recebimentos ao alcance da pessoa são publicadas. */
    canaisRecebimentos: string[]
    login: LeadAdsLoginConfigDto
    /** Por que o recebimento não funciona agora (Marketing desligado ou fora do plano). */
    indisponivel: string | null
    paginas: MetaPageDto[]
}

export interface AuthorizedPageDto {
    pageId: string
    nome: string
    conectada: boolean
}

export interface MetaQuestionDto {
    chave: string
    rotulo: string
    tipo: string
    opcoes: string[]
}

export interface MetaFormConfigDto {
    campos: Array<{ pergunta: string; destino: string }>
    autorizacoes: Array<{ aviso: string; finalidade: ConsentPurpose }>
    coluna: string
    filialId: string | null
    distribuicao: Distribution
    alternativa: FallbackDistribution | null
    vendedorId: string | null
    rodizio: string[]
}

export interface MetaFormListItemDto {
    id: string
    pageId: string
    paginaNome: string
    nome: string
    situacaoMeta: string
    ativo: boolean
    configurado: boolean
    /** Perguntas ou caixas de autorização que mudaram na Meta depois do mapeamento. */
    revisar: string[]
    /** `null` = a pessoa não alcança a empresa inteira. */
    pendencias: number | null
    versao: number
}

export interface MetaFormDetailDto extends MetaFormListItemDto {
    perguntas: MetaQuestionDto[]
    avisos: Array<{ chave: string; texto: string; premarcada: boolean }>
    mapeamento: Pick<MetaFormConfigDto, "campos" | "autorizacoes"> | null
    /** Mapeamento, destino e distribuição; `null` também para quem não administra os formulários (nem recebe as opções). */
    configuracao: MetaFormConfigDto | null
    destinos: Array<{ id: string; label: string }>
    colunas: Array<{ id: string; label: string }>
    filiais: Array<{ id: string; label: string }>
    vendedores: Array<{ id: string; label: string }>
    sincronizadoEm: string
}

export interface MetaReceiptDto {
    id: string
    formularioId: string | null
    formularioNome: string
    estado: ReceiptState
    estadoLabel: string
    /** O que aconteceu e o que fazer, sem resposta nem identificador da pessoa. */
    explicacao: string | null
    camposPendentes: string[]
    recebidaEm: string
    resolvidaEm: string | null
    expiraEm: string | null
    leadId: string | null
    criado: boolean
    podeRecuperar: boolean
}

export interface MetaReceiptListDto {
    itens: MetaReceiptDto[]
    page: number
    limit: number
    total: number
}

export interface MetaSimulationDto {
    ok: boolean
    resultado: string
    campos: Array<{ pergunta: string; destino: string; situacao: "aplicado" | "vazio" | "invalido" }>
    coluna: string
    filial: string | null
    responsavel: string
    avisos: string[]
}
