/**
 * Classificação dos erros da Meta (envio e status `failed` do webhook), cópia da tabela do
 * orquestrador antigo (`meta-failure-classifier.ts` + `toDispatchError`/`RETRYABLE_META_CODES`).
 * Códigos: https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes
 *
 * `reason` é o texto pt-BR exibido nas telas; `metaDetails` preserva `error_data.details` (a causa
 * real dos códigos genéricos, como 131000). Função pura.
 */

export type MetaFailureCode =
    | "CUSTOMER_SERVICE_WINDOW_CLOSED"
    | "RECIPIENT_UNAVAILABLE"
    | "INVALID_RECIPIENT"
    | "SPAM_RATE_LIMITED"
    | "RATE_LIMITED"
    | "ACCOUNT_RESTRICTED"
    | "PAYMENT_REQUIRED"
    | "MEDIA_ERROR"
    | "CHANNEL_ERROR"
    | "TEMPLATE_ERROR"
    | "CREDENTIALS_INVALID"
    | "META_UNAVAILABLE"
    | "SEND_OUTCOME_UNKNOWN"
    | "UNKNOWN"

export interface MetaFailure {
    code: MetaFailureCode
    reason: string
    retryable: boolean
    metaCode?: number
    metaTitle?: string
    metaDetails?: string
}

interface Rule {
    code: MetaFailureCode
    reason: string
    retryable: boolean
}

const WINDOW_CLOSED: Rule = { code: "CUSTOMER_SERVICE_WINDOW_CLOSED", reason: "Janela de 24 horas fechada: só é possível enviar template aprovado.", retryable: false }

const RULES: ReadonlyMap<number, Rule> = new Map<number, Rule>([
    [131047, WINDOW_CLOSED],
    [470, WINDOW_CLOSED],
    [131026, { code: "RECIPIENT_UNAVAILABLE", reason: "Mensagem não entregável: o número pode não ter WhatsApp ou não aceitou os termos atuais.", retryable: false }],
    [131049, { code: "RECIPIENT_UNAVAILABLE", reason: "A Meta não entregou a mensagem para preservar o engajamento do usuário. Tente mais tarde.", retryable: true }],
    [131050, { code: "RECIPIENT_UNAVAILABLE", reason: "O usuário optou por não receber mensagens de marketing.", retryable: false }],
    [131021, { code: "INVALID_RECIPIENT", reason: "O destinatário é o próprio número remetente.", retryable: false }],
    [131030, { code: "INVALID_RECIPIENT", reason: "Destinatário fora da lista de números permitidos (conta em modo de teste).", retryable: false }],
    [131048, { code: "SPAM_RATE_LIMITED", reason: "Limite de envio atingido por denúncias de spam/qualidade do número.", retryable: true }],
    [131056, { code: "RATE_LIMITED", reason: "Muitas mensagens para o mesmo destinatário em pouco tempo.", retryable: true }],
    [130429, { code: "RATE_LIMITED", reason: "Limite de vazão (throughput) do número atingido.", retryable: true }],
    [80007, { code: "RATE_LIMITED", reason: "Limite de chamadas da conta do WhatsApp Business atingido.", retryable: true }],
    [4, { code: "RATE_LIMITED", reason: "Limite de chamadas do app na Meta atingido.", retryable: true }],
    [17, { code: "RATE_LIMITED", reason: "Limite de chamadas do usuário na Meta atingido.", retryable: true }],
    [32, { code: "RATE_LIMITED", reason: "Limite de chamadas da página na Meta atingido.", retryable: true }],
    [613, { code: "RATE_LIMITED", reason: "Limite de chamadas da Meta atingido.", retryable: true }],
    [130472, { code: "RECIPIENT_UNAVAILABLE", reason: "O número do usuário faz parte de um experimento da Meta e não recebeu a mensagem de marketing.", retryable: false }],
    [131031, { code: "ACCOUNT_RESTRICTED", reason: "A conta do WhatsApp Business está bloqueada.", retryable: false }],
    [368, { code: "ACCOUNT_RESTRICTED", reason: "A conta está temporariamente bloqueada por violação de política.", retryable: false }],
    [131042, { code: "PAYMENT_REQUIRED", reason: "Problema de pagamento na conta do WhatsApp Business.", retryable: false }],
    [131052, { code: "MEDIA_ERROR", reason: "Falha ao baixar a mídia.", retryable: false }],
    [131053, { code: "MEDIA_ERROR", reason: "Falha ao enviar a mídia (tipo ou tamanho não suportado).", retryable: false }],
    [131051, { code: "CHANNEL_ERROR", reason: "Tipo de mensagem não suportado.", retryable: false }],
    [131000, { code: "CHANNEL_ERROR", reason: "Erro desconhecido na Meta ao enviar a mensagem.", retryable: true }],
    [131016, { code: "CHANNEL_ERROR", reason: "Serviço da Meta indisponível no momento.", retryable: true }],
    [1, { code: "META_UNAVAILABLE", reason: "Erro temporário na Meta.", retryable: true }],
    [2, { code: "META_UNAVAILABLE", reason: "Serviço da Meta temporariamente indisponível.", retryable: true }],
    [132000, { code: "TEMPLATE_ERROR", reason: "Quantidade de parâmetros diferente da esperada pelo template.", retryable: false }],
    [132001, { code: "TEMPLATE_ERROR", reason: "Template inexistente ou não aprovado no idioma informado.", retryable: false }],
    [132005, { code: "TEMPLATE_ERROR", reason: "Texto do template com parâmetros ficou longo demais.", retryable: false }],
    [132007, { code: "TEMPLATE_ERROR", reason: "Conteúdo do template viola a política da Meta.", retryable: false }],
    [132012, { code: "TEMPLATE_ERROR", reason: "Formato de parâmetro incompatível com o template.", retryable: false }],
    [132015, { code: "TEMPLATE_ERROR", reason: "Template pausado por baixa qualidade.", retryable: false }],
    [132016, { code: "TEMPLATE_ERROR", reason: "Template desativado por baixa qualidade.", retryable: false }],
    [190, { code: "CREDENTIALS_INVALID", reason: "Token de acesso do número inválido ou expirado: cadastre um token novo em Configurações › WhatsApp.", retryable: false }],
])

export interface MetaErrorInput {
    code?: number
    httpStatus?: number
    message?: string
    title?: string
    details?: string
    network?: boolean
}

/** Classifica o primeiro erro da Meta. Sem regra: repetível só para 5xx/429/rede. */
export function classifyMetaFailure(error: MetaErrorInput | undefined): MetaFailure {
    const rule = error?.code === undefined ? undefined : RULES.get(error.code)
    const http = error?.httpStatus
    const transport = error?.network === true || (http !== undefined && (http >= 500 || http === 429))
    const fallbackReason = error?.details ?? error?.message ?? error?.title ?? "A Meta não informou o motivo da falha."
    const code: MetaFailureCode =
        rule?.code ??
        (error?.code !== undefined && error.code >= 132000 && error.code < 133000 ? "TEMPLATE_ERROR" : transport ? "META_UNAVAILABLE" : "UNKNOWN")
    return {
        code,
        reason: rule?.reason ?? fallbackReason,
        retryable: rule?.retryable ?? transport,
        ...(error?.code === undefined ? {} : { metaCode: error.code }),
        ...(error?.title === undefined ? {} : { metaTitle: error.title }),
        ...(error?.details === undefined ? {} : { metaDetails: error.details }),
    }
}

/** Texto do erro com o código da Meta, para telas e eventos (`... (Meta 131047)`). */
export function failureMessage(failure: MetaFailure): string {
    return failure.metaCode === undefined ? failure.reason : `${failure.reason} (Meta ${failure.metaCode})`
}

export const isCredentialFailure = (failure: MetaFailure) => failure.code === "CREDENTIALS_INVALID"
