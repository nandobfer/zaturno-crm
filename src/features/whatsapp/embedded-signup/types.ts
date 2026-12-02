/**
 * Cadastro incorporado (Embedded Signup da Meta, ZC-81) — tipos e rótulos puros, usados pela tela e pelo servidor.
 */

/** Eventos de conclusão aceitos pelo backend: número novo (`FINISH`) ou coexistência com o app WhatsApp Business. */
export const EMBEDDED_SIGNUP_FINISH_EVENTS = ["FINISH", "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING"] as const
export type EmbeddedSignupFinishEvent = (typeof EMBEDDED_SIGNUP_FINISH_EVENTS)[number]

/** Etapas da conexão, na ordem em que o servidor as executa. */
export const EMBEDDED_SIGNUP_STEPS = ["troca_codigo", "validacao_token", "leitura_numero", "inscricao_webhook", "registro", "cadastro"] as const
export type EmbeddedSignupStep = (typeof EMBEDDED_SIGNUP_STEPS)[number]

export const EMBEDDED_SIGNUP_STEP_LABELS: Record<EmbeddedSignupStep, string> = {
    troca_codigo: "Autorização da Meta",
    validacao_token: "Validação do acesso",
    leitura_numero: "Leitura do número",
    inscricao_webhook: "Recebimento de mensagens",
    registro: "Registro na API de Nuvem",
    cadastro: "Cadastro na empresa",
}

/** Códigos de erro próprios do Cadastro incorporado. */
export const EMBEDDED_SIGNUP_ERROR = {
    unavailable: "EMBEDDED_SIGNUP_UNAVAILABLE",
    pinRequired: "TWO_STEP_PIN_REQUIRED",
    expired: "EMBEDDED_SIGNUP_EXPIRED",
    sessionNotFound: "EMBEDDED_SIGNUP_SESSION_NOT_FOUND",
} as const

/** `details` dos erros do Cadastro incorporado: a etapa que falhou e, quando falta o PIN, a sessão pendente. */
export interface EmbeddedSignupErrorDetails {
    etapa?: EmbeddedSignupStep
    sessaoId?: string
}

/** Configuração pública (sem segredo) para carregar o SDK e abrir o fluxo. */
export interface EmbeddedSignupConfigDto {
    disponivel: boolean
    appId: string | null
    configId: string | null
    sdkVersion: string
    /** Motivo em pt-BR quando indisponível. */
    motivo: string | null
}

/** Resposta do `GET …/numbers/embedded-signup` (tela e ferramenta do assistente). */
export interface EmbeddedSignupInfoDto {
    config: EmbeddedSignupConfigDto
    /** Caminho da tela que abre o Cadastro incorporado pronto (`?conectar=meta`). */
    link: string
    orientacao: string[]
}

/** Parâmetro da tela de números que abre o diálogo do Cadastro incorporado. */
export const EMBEDDED_SIGNUP_OPEN_PARAM = "conectar"
export const EMBEDDED_SIGNUP_OPEN_VALUE = "meta"

export const embeddedSignupLink = (slug: string) => `/${slug}/configuracoes/whatsapp/meta?${EMBEDDED_SIGNUP_OPEN_PARAM}=${EMBEDDED_SIGNUP_OPEN_VALUE}`

export const EMBEDDED_SIGNUP_GUIDANCE = [
    "Abra o link e clique em \"Conectar com a Meta\": a janela da Meta abre no navegador.",
    "Entre com a conta do Facebook que administra a empresa na Meta (ou crie o portfólio empresarial no próprio fluxo).",
    "Escolha ou crie a conta do WhatsApp Business e o número; para manter o app WhatsApp Business no celular, escolha conectar o app existente.",
    "Confirme o número pelo código da Meta e conceda as permissões pedidas.",
    "Ao concluir, o Zaturno registra o número, liga o recebimento de mensagens e o mostra na lista de números.",
] as const
