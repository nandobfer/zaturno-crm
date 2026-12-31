import type { ButtonStatus, ConfirmationMode, FormField, PendingReason, SiteProblem, SiteStatus } from "./constants"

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

export interface WhatsAppButtonDto {
    id: string
    nome: string
    identificador: string
    seletor: string
    whatsappNumberId: string
    /** `null` = o número não existe mais. */
    numero: { titulo: string; canal: "meta" | "web"; telefone: string | null } | null
    mensagem: string
    ativo: boolean
    situacao: ButtonStatus
    /** O que impede o destino de receber agora. */
    motivo: string | null
    detectadoEm: string | null
    /** Só para quem vê a origem de todas as filiais. */
    totais: { emitidas: number; vinculadas: number; ultimoVinculoEm: string | null } | null
    versao: number
}

export interface ButtonTestDto {
    aprovado: boolean
    mensagem: string
    link: string | null
    verificacoes: Array<{ ok: boolean; texto: string }>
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
    botoes: WhatsAppButtonDto[]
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
    /** Destinos dos botões de WhatsApp; `motivo` = por que não pode ser usado agora. */
    numeros: Array<{ id: string; titulo: string; canal: "meta" | "web"; telefone: string | null; motivo: string | null }>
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
