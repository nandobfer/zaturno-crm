/**
 * Mensagens da tela de entrada (módulo puro, usado pelo servidor e pelo navegador). Os códigos vêm do
 * `CredentialsSignin.code` do login por senha ou do `?error=` que o Auth.js/callback `signIn` devolvem.
 */

export const SIGN_IN_INVALID_MESSAGE = "E-mail ou senha inválidos."
import { APP_HOME_PATH } from "@/lib/auth/paths"
export const SIGN_IN_INACTIVE_MESSAGE = "Usuário sem acesso. Fale com o administrador."
export const SIGN_IN_GENERIC_MESSAGE = "Não foi possível entrar agora. Tente novamente em instantes."

/** `CredentialsSignin.code` do usuário desativado (só depois de a senha conferir). */
export const INACTIVE_USER_CODE = "inactive"

/** Códigos em `?error=` devolvidos pelo callback `signIn` do Google. */
export const SIGN_IN_ERROR_CODES = {
    userInactive: "UserInactive",
    signupUnavailable: "SignupUnavailable",
    googleFailed: "GoogleSignInFailed",
} as const

const URL_ERROR_MESSAGES: Record<string, string> = {
    [SIGN_IN_ERROR_CODES.userInactive]: SIGN_IN_INACTIVE_MESSAGE,
    [SIGN_IN_ERROR_CODES.signupUnavailable]:
        "Cadastro indisponível no momento: nenhum perfil padrão válido está configurado. Peça a um administrador para configurar a integração Autenticação.",
    [SIGN_IN_ERROR_CODES.googleFailed]: "Não foi possível entrar com o Google agora. Tente novamente em instantes; se persistir, avise um administrador.",
    CredentialsSignin: SIGN_IN_INVALID_MESSAGE,
}

/** Mensagem do `?error=` da tela de entrada; `null` sem erro. Código desconhecido → mensagem genérica. */
export function signInErrorMessage(code: string | null | undefined): string | null {
    if (!code) return null
    return URL_ERROR_MESSAGES[code] ?? SIGN_IN_GENERIC_MESSAGE
}

/** Mensagem do login por senha a partir do `code` do `CredentialsSignin`. */
export function credentialsErrorMessage(code: string | null | undefined): string {
    return code === INACTIVE_USER_CODE ? SIGN_IN_INACTIVE_MESSAGE : SIGN_IN_INVALID_MESSAGE
}

/** Resultado do `signIn("credentials", { redirect: false })` do cliente do Auth.js. */
export interface CredentialsSignInResult {
    error?: string | null
    code?: string | null
    ok?: boolean
}

/** Mensagem de erro do login por senha; `null` quando entrou. */
export function credentialsResultMessage(result: CredentialsSignInResult | null | undefined): string | null {
    if (!result) return SIGN_IN_GENERIC_MESSAGE
    if (!result.error) return result.ok === false ? SIGN_IN_GENERIC_MESSAGE : null
    return result.error === "CredentialsSignin" ? credentialsErrorMessage(result.code) : SIGN_IN_GENERIC_MESSAGE
}

const AUTH_PAGES = ["/sign-in", "/sign-up"]

/**
 * Destino depois de entrar: só caminhos RELATIVOS da própria aplicação (contra redirecionamento aberto).
 * Externo, protocolo relativo (`//host`), vazio, a raiz (`/`, página pública) ou a própria tela de entrada/cadastro →
 * `/inicio`.
 */
export function safeCallbackUrl(raw: string | null | undefined): string {
    const value = raw?.trim() ?? ""
    if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return APP_HOME_PATH
    const path = value.split(/[?#]/)[0]!
    // A raiz é a página pública de apresentação: quem entra vai ao início do app.
    if (path === "/" || AUTH_PAGES.some((page) => path === page || path.startsWith(`${page}/`))) return APP_HOME_PATH
    return value
}
