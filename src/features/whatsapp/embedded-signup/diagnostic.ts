/**
 * Diagnóstico das tentativas do Cadastro incorporado encerradas sem conclusão (ZC-86) — módulo puro, usado pela tela
 * (antes de enviar) e pela rota de eventos (antes de registrar). O texto livre da Meta passa pela máscara de segredos e
 * é cortado no limite, para que um texto comprido não faça o registro inteiro ser recusado.
 */

export const DIAGNOSTIC_LIMITS = { currentStep: 120, errorId: 120, errorMessage: 500, sessionId: 200 } as const
/** Teto do texto bruto aceito pela rota antes da máscara e do corte (acima disso o corpo é abuso, não diagnóstico). */
export const DIAGNOSTIC_RAW_MAX = 5_000

export const MASKED = "[removido]"

/** Nome de campo sensível, sozinho ou como sufixo (`access_token`, `accessToken`, `twoStepPin`, `app_secret`…). */
const SECRET_KEY = "\\w*?(?:token|secret|segredo|senha|password|pin|código|codigo|code)"
const VALUE = `"[^"]*"|'[^']*'|[^\\s,;)}\\]]+`
/**
 * `token=…`, `code: …`, `senha=…` e a forma de JSON/objeto `"pin":"135790"`/`'token': x` (qualquer valor): mascara o valor
 * depois do nome do campo, com ou sem aspas.
 */
const KEYED_SECRET = new RegExp(`(["']?)\\b(${SECRET_KEY})\\1(\\s*[:=]\\s*)(${VALUE})`, "gi")
/** `PIN 123456`/`code AQD1…`: só valor com dígito depois de espaço, para não apagar frases como "invalid token provided". */
const SPACED_SECRET = new RegExp(`\\b(${SECRET_KEY})(\\s+)([^\\s,;)}\\]]*\\d[^\\s,;)}\\]]*)`, "gi")

const SECRET_PATTERNS: RegExp[] = [
    /\bBearer\s+[^\s,;)]+/gi,
    // Token de acesso da Meta (começa por EAA) e sequências opacas longas (tokens, codes do OAuth).
    /\bEAA[A-Za-z0-9]{10,}/g,
    /\b(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{32,}\b/g,
    // Seis dígitos soltos têm o formato do PIN de duas etapas (códigos de erro da Meta vêm com `#` e ficam).
    /(?<![#\w])\d{6}(?!\w)/g,
]

/** Troca possíveis segredos por {@link MASKED}. */
export function maskSecrets(text: string): string {
    const keyed = text
        .replace(KEYED_SECRET, (_match, quote: string, key: string, sep: string) => `${quote}${key}${quote}${sep}${MASKED}`)
        .replace(SPACED_SECRET, (_match, key: string, sep: string) => `${key}${sep}${MASKED}`)
    return SECRET_PATTERNS.reduce((acc, pattern) => acc.replace(pattern, MASKED), keyed)
}

/** Corta no limite, com reticências. */
export function clip(text: string, max: number): string {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Texto livre da Meta pronto para o registro: sem segredos e dentro do limite (`null` se vazio). */
export function sanitizeDiagnosticText(text: string | null | undefined): string | null {
    const trimmed = text?.trim()
    if (!trimmed) return null
    return clip(maskSecrets(trimmed), DIAGNOSTIC_LIMITS.errorMessage)
}
