/** Marketing (ZC-93): vocabulário da origem publicitária, da autorização e dos prazos. Módulo PURO: tela e servidor. */

export const ORIGIN_CLASSES = ["anuncio_whatsapp", "formulario_meta", "publicacao", "organica", "campanha_site", "desconhecida", "nao_confirmada", "restrita", "anunciante_nao_confirmado"] as const
export type OriginClass = (typeof ORIGIN_CLASSES)[number]

export const ORIGIN_LABELS: Record<OriginClass, string> = {
    anuncio_whatsapp: "Anúncio do WhatsApp",
    formulario_meta: "Formulário da Meta",
    publicacao: "Publicação",
    organica: "Orgânica",
    campanha_site: "Campanha no site",
    desconhecida: "Origem desconhecida",
    nao_confirmada: "Origem não confirmada",
    restrita: "Origem restrita",
    anunciante_nao_confirmado: "Anunciante não confirmado",
}

export const ORIGIN_HINTS: Record<OriginClass, string> = {
    anuncio_whatsapp: "O contato chegou por um anúncio que abre conversa no WhatsApp.",
    formulario_meta: "O contato preencheu um formulário instantâneo do Facebook ou do Instagram.",
    publicacao: "O contato chegou por uma publicação comum, sem anúncio pago.",
    organica: "A origem informada é orgânica, sem anúncio.",
    campanha_site: "O contato visitou o site por um link de campanha e enviou um formulário ou chamou no WhatsApp pelo site.",
    desconhecida: "O contato chegou sem informação de origem. Isso não quer dizer que ela seja orgânica.",
    nao_confirmada: "A informação de origem recebida é insuficiente ou contraditória.",
    restrita: "O contato não tem autorização publicitária válida: os dados da origem não ficam guardados.",
    anunciante_nao_confirmado: "Anúncio com anunciante não confirmado: este número de WhatsApp é usado por mais de uma empresa.",
}

/** Classes que só existem numa interação registrada (as demais vivem só no resumo do lead). */
export const RECORDED_ORIGIN_CLASSES = ["anuncio_whatsapp", "formulario_meta", "publicacao", "organica", "campanha_site", "nao_confirmada", "anunciante_nao_confirmado"] as const satisfies readonly OriginClass[]
/** Classes que contam como origem conhecida na jornada (primeira e última). */
export const KNOWN_ORIGIN_CLASSES = ["anuncio_whatsapp", "formulario_meta", "publicacao", "organica", "campanha_site", "anunciante_nao_confirmado"] as const satisfies readonly OriginClass[]
/** Classes contadas como origem identificada na telemetria (sem ambiguidade). */
export const IDENTIFIED_ORIGIN_CLASSES: readonly OriginClass[] = ["anuncio_whatsapp", "formulario_meta", "publicacao", "organica", "campanha_site"]

/** `whatsapp_site` = visita ao site ligada à conversa pela referência da mensagem (ZC-97). */
export const INTERACTION_CHANNELS = ["whatsapp", "site", "whatsapp_site", "formulario_meta"] as const
export type InteractionChannel = (typeof INTERACTION_CHANNELS)[number]
export const INTERACTION_CHANNEL_LABELS: Record<InteractionChannel, string> = { whatsapp: "WhatsApp", site: "Site", whatsapp_site: "WhatsApp via site", formulario_meta: "Formulário da Meta" }
/** Plataforma comprovada pelo identificador de clique; `outra` = só a parametrização do link. */
export const INTERACTION_SOURCES = ["meta", "google", "outra"] as const
export type InteractionSource = (typeof INTERACTION_SOURCES)[number]
export const INTERACTION_SOURCE_LABELS: Record<Exclude<InteractionSource, "outra">, string> = { meta: "Meta", google: "Google" }

export const INTERACTION_KINDS = ["aquisicao", "posterior"] as const
export type InteractionKind = (typeof INTERACTION_KINDS)[number]
export const INTERACTION_KIND_LABELS: Record<InteractionKind, string> = { aquisicao: "Aquisição", posterior: "Interação posterior" }

export const CONSENT_PURPOSES = ["atribuicao", "compartilhamento"] as const
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number]
export const CONSENT_PURPOSE_LABELS: Record<ConsentPurpose, string> = {
    atribuicao: "Atribuição publicitária interna",
    compartilhamento: "Compartilhamento com plataformas de anúncios",
}
export const CONSENT_PURPOSE_HINTS: Record<ConsentPurpose, string> = {
    atribuicao: "Guardar de qual anúncio ou publicação o contato veio, para uso só da empresa.",
    compartilhamento: "Enviar à plataforma de anúncios o resultado comercial do contato. Só acontece nos destinos que a empresa ativar.",
}

/** Estados gravados numa manifestação; `desconhecida` é a ausência dela. */
export const STORED_CONSENT_STATES = ["autorizada", "recusada", "revogada", "expirada"] as const
export type StoredConsentState = (typeof STORED_CONSENT_STATES)[number]
export type ConsentState = "desconhecida" | StoredConsentState
export const CONSENT_STATE_LABELS: Record<ConsentState, string> = {
    desconhecida: "Desconhecida",
    autorizada: "Autorizada",
    recusada: "Recusada",
    revogada: "Revogada",
    expirada: "Expirada",
}

/** Fontes que uma pessoa pode registrar; `site` é só do aviso de consentimento do site (ZC-97). */
export const MANUAL_CONSENT_SOURCES = ["whatsapp", "telefone", "presencial", "email", "formulario", "outro"] as const
export type ManualConsentSource = (typeof MANUAL_CONSENT_SOURCES)[number]
export const CONSENT_SOURCES = [...MANUAL_CONSENT_SOURCES, "site"] as const
export type ConsentSource = (typeof CONSENT_SOURCES)[number]
export const CONSENT_SOURCE_LABELS: Record<ConsentSource, string> = {
    whatsapp: "Conversa no WhatsApp",
    telefone: "Telefone",
    presencial: "Presencial",
    email: "E-mail",
    formulario: "Formulário assinado",
    outro: "Outro",
    site: "Aviso de consentimento do site",
}

/** Prazos da política global, em dias (D4: valores de fábrica). */
export const RETENTION_FIELDS = ["validadeAutorizacao", "retencaoEvidencias", "retencaoJornada", "retencaoComprovantes"] as const
export type RetentionField = (typeof RETENTION_FIELDS)[number]
export type RetentionTerms = Record<RetentionField, number>

export const DEFAULT_RETENTION_TERMS: Readonly<RetentionTerms> = {
    validadeAutorizacao: 365,
    retencaoEvidencias: 90,
    retencaoJornada: 365,
    retencaoComprovantes: 1825,
}
export const RETENTION_MAX_DAYS = 3650

export const RETENTION_LABELS: Record<RetentionField, string> = {
    validadeAutorizacao: "Validade da autorização",
    retencaoEvidencias: "Retenção das evidências técnicas",
    retencaoJornada: "Retenção da jornada publicitária",
    retencaoComprovantes: "Retenção dos comprovantes",
}
export const RETENTION_HINTS: Record<RetentionField, string> = {
    validadeAutorizacao: "Período durante o qual uma manifestação autorizada permanece válida, contado da manifestação.",
    retencaoEvidencias: "Período de armazenamento dos identificadores e referências técnicas, contado da interação.",
    retencaoJornada: "Período durante o qual as interações permanecem disponíveis na jornada, contado de cada interação.",
    retencaoComprovantes: "Período de preservação do comprovante após encerramento, recusa ou revogação.",
}

export const POLICY_GUIDANCE =
    "A redução de prazos pode antecipar vencimentos e excluir dados existentes. A ampliação vale para novos registros e não recupera dados excluídos nem reativa autorizações anteriores."
export const REDUCTION_TITLE = "Reduzir prazos de Marketing?"
export const REDUCTION_MESSAGE =
    "Os novos prazos também serão aplicados aos registros existentes e poderão antecipar o vencimento de autorizações e a exclusão de dados publicitários. Dados excluídos não poderão ser recuperados."

export const MARKETING_UNAVAILABLE_MESSAGE = "O plano da empresa não inclui Marketing."
export const JOURNEY_PAGE_SIZE = 10
export const MARKETING_UPDATED_EVENT = "marketing-updated"
