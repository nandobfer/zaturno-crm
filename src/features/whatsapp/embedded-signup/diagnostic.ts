/**
 * Diagnóstico das tentativas do Cadastro incorporado encerradas sem conclusão (ZC-86) — módulo puro, usado pela tela
 * (antes de enviar) e pela rota de eventos (antes de registrar). O texto livre da Meta passa pela máscara de segredos e
 * é cortado no limite, para que um texto comprido não faça o registro inteiro ser recusado.
 */

export const DIAGNOSTIC_LIMITS = { currentStep: 120, errorId: 120, errorMessage: 500, sessionId: 200 } as const
/** Teto do texto bruto aceito pela rota antes da máscara e do corte (acima disso o corpo é abuso, não diagnóstico). */
export const DIAGNOSTIC_RAW_MAX = 5_000

export const MASKED = "[removido]"

const SECRET_KEYS = "access[_ ]?token|token|code|código|codigo|pin|secret|segredo|senha|password|app[_ ]?secret|client[_ ]?secret"
/**
 * `token=…`, `code: …`, `senha=…` (qualquer valor) e `PIN 123456`/`code AQD1…` (valor com dígito depois de espaço, para
 * não apagar frases como "invalid token provided"): mascara o valor depois da palavra-chave.
 */
const KEYED_SECRET = new RegExp(`\\b(${SECRET_KEYS})(\\s*[:=]\\s*)("[^"]*"|'[^']*'|[^\\s,;)]+)|\\b(${SECRET_KEYS})(\\s+)([^\\s,;)]*\\d[^\\s,;)]*)`, "gi")

const SECRET_PATTERNS: RegExp[] = [
    /\bBearer\s+[^\s,;)]+/gi,
    // Token de acesso da Meta (começa por EAA) e sequências opacas longas (tokens, codes do OAuth).
    /\bEAA[A-Za-z0-9]{10,}/g,
    /\b(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{32,}\b/g,
]

/** Troca possíveis segredos por {@link MASKED}. */
export function maskSecrets(text: string): string {
    const keyed = text.replace(KEYED_SECRET, (_match, key: string | undefined, sep: string | undefined, _value, key2: string | undefined, sep2: string | undefined) =>
        key !== undefined ? `${key}${sep ?? ""}${MASKED}` : `${key2 ?? ""}${sep2 ?? ""}${MASKED}`,
    )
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
