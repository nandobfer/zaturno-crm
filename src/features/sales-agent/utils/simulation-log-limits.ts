import { createHash } from "node:crypto"
import { SALES_AGENT_SIMULATOR_LOG_DAYS_DEFAULT, SALES_AGENT_SIMULATOR_LOG_DAYS_MAX, SALES_AGENT_SIMULATOR_LOG_DAYS_MIN } from "@/features/ai/constants"

/**
 * Regras puras do log do Simulador (ZC-70): retenção, sanitização, cortes por campo e teto do documento, hash e
 * diferença da configuração. Sem banco nem rede.
 */

const DAY_MS = 24 * 60 * 60 * 1000

/** Teto do prompt e das instruções de cada chamada (caracteres). */
export const SIMULATION_LOG_PROMPT_MAX = 200_000
/** Teto da entrada/saída serializada de cada ferramenta e do texto de cada passo (caracteres). */
export const SIMULATION_LOG_FIELD_MAX = 50_000
/** Teto do documento inteiro (bytes do JSON), bem abaixo dos 16 MB do BSON. */
export const SIMULATION_LOG_DOCUMENT_MAX = 8 * 1024 * 1024
export const TRUNCATED_MARK = "…[cortado]"

/** Dias de retenção vigentes: ausente, fora da faixa ou inválido → padrão (7). */
export function simulationLogDays(settings: { simulatorLogDays?: unknown } | null | undefined): number {
    const value = settings?.simulatorLogDays
    if (typeof value !== "number" || !Number.isInteger(value) || value < SALES_AGENT_SIMULATOR_LOG_DAYS_MIN || value > SALES_AGENT_SIMULATOR_LOG_DAYS_MAX) return SALES_AGENT_SIMULATOR_LOG_DAYS_DEFAULT
    return value
}

export function simulationPurgeAt(now: Date, days: number): Date {
    return new Date(now.getTime() + days * DAY_MS)
}

// `token` só no fim do nome (`appToken`, `token`): contagens como `tokens` e `maxOutputTokens` ficam.
const SECRET_KEY = /token$|secret|segredo|apikey|api_key|senha|password|authorization/i

/** Cópia profunda sem as chaves com cara de segredo (rede de segurança; nada disso deveria chegar aqui). */
export function sanitize<T>(value: T): T {
    const walk = (input: unknown): unknown => {
        if (Array.isArray(input)) return input.map(walk)
        if (input instanceof Date) return new Date(input.getTime())
        if (input instanceof Uint8Array) return `[${input.byteLength} bytes]`
        if (input && typeof input === "object") {
            const out: Record<string, unknown> = {}
            for (const [key, item] of Object.entries(input as Record<string, unknown>)) {
                if (SECRET_KEY.test(key)) continue
                if (item === undefined || typeof item === "function") continue
                out[key] = walk(item)
            }
            return out
        }
        return input
    }
    return walk(value) as T
}

/** Coletor dos caminhos cortados. */
export class TruncationTracker {
    readonly campos: string[] = []
    text(path: string, value: string | null | undefined, max: number): string {
        const text = value ?? ""
        if (text.length <= max) return text
        this.campos.push(path)
        return text.slice(0, max) + TRUNCATED_MARK
    }
    /** Valor qualquer: fica como está se o JSON couber; senão vira o JSON cortado (string). */
    value(path: string, value: unknown, max: number): unknown {
        if (value === undefined) return null
        let json: string
        try {
            json = JSON.stringify(value) ?? "null"
        } catch {
            this.campos.push(path)
            return "[não serializável]"
        }
        if (json.length <= max) return value
        this.campos.push(path)
        return json.slice(0, max) + TRUNCATED_MARK
    }
}

export const jsonSize = (value: unknown): number => Buffer.byteLength(JSON.stringify(value) ?? "", "utf8")

interface ShrinkableCall {
    tentativas?: Array<{ passos?: Array<{ ferramentas?: Array<{ saida?: unknown; entrada?: unknown }>; texto?: string }> }>
}

export interface LimitedDocument {
    chamadas: ShrinkableCall[]
    [key: string]: unknown
}

/**
 * Teto do documento, em degraus determinísticos até o JSON caber: (1) saídas das ferramentas; (2) passos das tentativas
 * além da última; (3) todos os passos, inclusive da última; (4) prompts e instruções; (5) `configDiff`; (6) `config`;
 * (7) `resultado`; (8) `entrada`; (9) `chamadas` e `ferramentas`. Depois do último degrau só sobram campos escalares,
 * então o documento sempre cabe. Muta e registra o que cortou em `tracker`.
 */
export function enforceDocumentLimit(doc: LimitedDocument, tracker: TruncationTracker, max = SIMULATION_LOG_DOCUMENT_MAX): void {
    const fits = () => jsonSize(doc) <= max
    if (fits()) return
    doc.chamadas.forEach((call, ci) =>
        call.tentativas?.forEach((attempt, ai) =>
            attempt.passos?.forEach((step, si) =>
                step.ferramentas?.forEach((tool, ti) => {
                    if (tool.saida == null) return
                    tool.saida = TRUNCATED_MARK
                    tracker.campos.push(`chamadas.${ci}.tentativas.${ai}.passos.${si}.ferramentas.${ti}.saida`)
                }),
            ),
        ),
    )
    if (jsonSize(doc) <= max) return
    doc.chamadas.forEach((call, ci) =>
        call.tentativas?.forEach((attempt, ai) => {
            if (ai === (call.tentativas?.length ?? 0) - 1 || !attempt.passos?.length) return
            attempt.passos = []
            tracker.campos.push(`chamadas.${ci}.tentativas.${ai}.passos`)
        }),
    )
    if (fits()) return
    doc.chamadas.forEach((call, ci) =>
        call.tentativas?.forEach((attempt, ai) => {
            if (!attempt.passos?.length) return
            attempt.passos = []
            tracker.campos.push(`chamadas.${ci}.tentativas.${ai}.passos`)
        }),
    )
    if (fits()) return
    doc.chamadas.forEach((call, ci) => {
        const record = call as Record<string, unknown>
        for (const field of ["prompt", "instrucoes"]) {
            if (typeof record[field] !== "string" || record[field] === TRUNCATED_MARK) continue
            record[field] = TRUNCATED_MARK
            tracker.campos.push(`chamadas.${ci}.${field}`)
        }
    })
    const drop = (field: string, empty: unknown) => {
        if (fits() || doc[field] == null) return
        doc[field] = empty
        tracker.campos.push(field)
    }
    drop("configDiff", [])
    drop("config", null)
    drop("resultado", null)
    drop("entrada", {})
    drop("chamadas", [])
    drop("ferramentas", [])
}

/** JSON com as chaves em ordem (hash estável da configuração). */
export function stableStringify(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`
    if (value && typeof value === "object" && !(value instanceof Date)) {
        return `{${Object.keys(value as Record<string, unknown>)
            .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
            .sort()
            .map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`)
            .join(",")}}`
    }
    return JSON.stringify(value ?? null)
}

export function stableHash(value: unknown): string {
    return createHash("sha256").update(stableStringify(value)).digest("hex")
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date)

/** Caminhos em que a configuração usada difere da salva (arrays comparados por inteiro). */
export function configDiff(saved: unknown, used: unknown, prefix = ""): Array<{ caminho: string; salvo: unknown; usado: unknown }> {
    if (isPlainObject(saved) && isPlainObject(used)) {
        const keys = [...new Set([...Object.keys(saved), ...Object.keys(used)])].sort()
        return keys.flatMap((key) => configDiff(saved[key], used[key], prefix ? `${prefix}.${key}` : key))
    }
    if (stableStringify(saved) === stableStringify(used)) return []
    return [{ caminho: prefix || "(raiz)", salvo: saved ?? null, usado: used ?? null }]
}
