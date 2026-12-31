import type { ConsentPurpose, ConsentSource, ConsentState, InteractionKind, OriginClass, RetentionField, RetentionTerms } from "./constants"

/** Selo do card, da lista e da ficha: só a classe visível agora. */
export interface LeadOriginBadgeDto {
    classificacao: OriginClass
    label: string
}

export interface OriginReferenceDto {
    id: string
    nome: string
}

export interface MarketingInteractionDto {
    id: string
    classificacao: OriginClass
    label: string
    natureza: InteractionKind
    titulo: string | null
    canal: string
    fonte: string
    campanha: string | null
    conjunto: string | null
    anuncio: string | null
    /** Só nos formulários da Meta (ZC-96). */
    formulario: string | null
    pagina: string | null
    plataforma: string | null
    /** Só nas visitas ao site (ZC-94): nome do site e o que o link de campanha informou. */
    site: string | null
    origem: string | null
    meio: string | null
    termo: string | null
    conteudo: string | null
    /** Conversa do WhatsApp confirmada pela referência do site (ZC-97). */
    vinculoEm: string | null
    ocorridaEm: string
}

export interface LeadJourneyDto {
    aquisicao: { classificacao: OriginClass; label: string; em: string | null }
    primeira: MarketingInteractionDto | null
    ultima: MarketingInteractionDto | null
    /** Vínculo mais recente entre o site e a conversa, em toda a jornada; `null` = sem evidência. */
    vinculoSite: { site: string | null; em: string } | null
    interacoes: MarketingInteractionDto[]
    page: number
    limit: number
    total: number
}

export interface MarketingConsentDto {
    id: string
    finalidade: ConsentPurpose
    estado: ConsentState
    fonte: ConsentSource
    textoVersao: number
    evidenciaRef: string
    manifestadaEm: string
    registradaEm: string
    registradaPorNome: string | null
    validaAte: string | null
}

export interface ConsentStatusDto {
    finalidade: ConsentPurpose
    estado: ConsentState
    validaAte: string | null
    /** Manifestações divergentes depois de unir cadastros: exige uma nova. */
    conflito: boolean
}

export interface ContactConsentsDto {
    contactId: string
    contatoNome: string
    situacao: ConsentStatusDto[]
    historico: MarketingConsentDto[]
    /** Para registrar autorização: finalidades ligadas e o texto vigente de cada uma. */
    textos: Array<{ finalidade: ConsentPurpose; versao: number; texto: string }>
    /** Motivo de não poder registrar autorização agora (recusa e revogação seguem disponíveis). */
    indisponivel: string | null
}

export interface ContactPrivacyDto {
    contactId: string
    contatoNome: string
    interacoes: MarketingInteractionDto[]
    totalInteracoes: number
    evidencias: number
    manifestacoes: number
    conversoes: number
}

export interface PrivacyErasureDto {
    interacoes: number
    evidencias: number
    conversoes: number
}

export interface MarketingConsentTextDto {
    versao: number
    finalidade: ConsentPurpose
    texto: string
    criadoEm: string
}

export interface MarketingSettingsDto {
    ativo: boolean
    plano: { available: boolean; reason: string | null }
    indicadores?: { qualificados: string[]; demonstracoes: string[] }
    finalidades: ConsentPurpose[]
    /** Texto vigente de cada finalidade (`null` = ainda não escrito). */
    textos: Record<ConsentPurpose, MarketingConsentTextDto | null>
    historicoTextos: MarketingConsentTextDto[]
    prazos: RetentionTerms
    numerosCompartilhados: number
    versao: number
    updatedAt: string | null
}

export interface MarketingPolicyDto {
    versao: number
    prazos: RetentionTerms
    /** Reduções confirmadas cuja limpeza ainda está em andamento. */
    pendente: boolean
    updatedAt: string | null
}

export interface PolicyImpactItemDto {
    campo: RetentionField
    de: number
    para: number
    reducao: boolean
    /** `null` = não foi possível apurar. */
    afetados: number | null
    vencidos: number | null
}

export interface MarketingPolicyImpactDto {
    versao: number
    itens: PolicyImpactItemDto[]
    exigeConfirmacao: boolean
    /** Prova de que a confirmação é desta alteração, sobre esta versão da política. */
    confirmacao: string
    estimativaDisponivel: boolean
}
