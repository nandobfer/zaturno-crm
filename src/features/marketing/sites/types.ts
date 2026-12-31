import type { ConfirmationMode, FormField, PendingReason, SiteProblem, SiteStatus } from "./constants"

export interface MarketingFormDto {
    id: string
    nome: string
    identificador: string
    seletor: string
    confirmacao: ConfirmationMode
    confirmacaoValor: string
    mapeamento: Record<FormField, string>
    filialId: string | null
    filialNome: string | null
    etapa: string
    etapaNome: string | null
    ativo: boolean
    /** O que impede o formulário de criar oportunidades agora. */
    problema: string | null
    ultimaSubmissaoEm: string | null
    pendencias: number
    versao: number
}

export interface MarketingSiteDto {
    id: string
    nome: string
    publicId: string
    origens: string[]
    ativo: boolean
    situacao: SiteStatus
    problema: { categoria: SiteProblem; titulo: string; orientacao: string; em: string } | null
    ultimaComunicacaoEm: string | null
    ultimaSubmissaoEm: string | null
    pendencias: number
    /** Só os metadados: o valor aparece uma vez, na emissão. */
    credencial: { prefixo: string; criadaEm: string } | null
    formularios: MarketingFormDto[]
    versao: number
}

export interface MarketingSitesDto {
    sites: MarketingSiteDto[]
    /** Endereço do script e da API para as instruções de instalação. */
    instalacao: { scriptUrl: string; apiUrl: string }
    textos: { atribuicao: number | null; compartilhamento: number | null }
    /** Por que a origem não está sendo guardada (o recebimento comercial continua). */
    origemIndisponivel: string | null
    ativacaoIndisponivel: string | null
}

export interface SiteOptionsDto {
    filiais: Array<{ id: string; nome: string }>
    etapas: Array<{ id: string; nome: string }>
}

export interface FormTestDto {
    aprovado: boolean
    resultado: string
    verificacoes: Array<{ ok: boolean; texto: string }>
}

export interface PendingSubmissionDto {
    id: string
    siteNome: string
    formularioNome: string
    categoria: PendingReason
    titulo: string
    acao: string
    recebidaEm: string
    venceEm: string
}

export interface PendingSubmissionDetailDto extends PendingSubmissionDto {
    campos: Partial<Record<FormField, string>>
    /** Contatos com o mesmo número que a pessoa alcança. */
    candidatos: Array<{ id: string; nome: string; clienteNome: string | null }>
}

export interface PendingOutcomeDto {
    situacao: "resolvida" | "pendente" | "descartada"
    mensagem: string
}
