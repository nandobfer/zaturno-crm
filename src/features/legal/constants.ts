/** Termos de uso e política de privacidade (integração "Termos e privacidade", ZC-9). Módulo PURO: tela e servidor. */

/** Limite de cada texto (Markdown). */
export const LEGAL_TEXT_MAX = 100_000
export const LEGAL_NOTES_MAX = 500

export const TERMS_PATH = "/termos"
export const PRIVACY_PATH = "/privacidade"
/** Instruções públicas de exclusão de conta e de dados (ZC-80): a URL informada à Meta. */
export const DATA_DELETION_PATH = "/exclusao-de-dados"


export const LEGAL_VERSION_OUTDATED_CODE = "LEGAL_VERSION_OUTDATED"
export const LEGAL_VERSION_OUTDATED_MESSAGE = "Há uma versão mais recente dos termos. Leia e aceite a versão atual."

export const LEGAL_CONFLICT_MESSAGE = "Outra versão foi publicada ao mesmo tempo. Recarregue e revise."

/** Evento no canal `private-integration-termos` (payload `{ versao }`). */
export const LEGAL_PUBLISHED_EVENT = "legal-published"
