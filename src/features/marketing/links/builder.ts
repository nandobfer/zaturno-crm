import { LINK_FIELDS, LINK_MACROS, LINK_PARAMS, type LinkField, type LinkPlatform } from "./constants"

const MACRO: Record<LinkPlatform, RegExp | null> = { google: /\{[^{}]*\}/g, meta: /\{\{[^{}]*\}\}/g, manual: null }

/** Por que o destino não serve, ou `null`. */
export function destinationProblem(value: string): string | null {
    let url: URL
    try {
        url = new URL(value.trim())
    } catch {
        return "Informe o endereço completo, começando com https://"
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return "Use um endereço http ou https"
    if (url.username || url.password) return "O endereço não pode ter usuário e senha"
    return null
}

/** Macro que a plataforma não documenta iria para o site como texto. */
export function macroProblem(platform: LinkPlatform, value: string): string | null {
    const pattern = MACRO[platform]
    if (!pattern) return null
    const unknown = (value.match(pattern) ?? []).find((macro) => !LINK_MACROS[platform].some((item) => item.valor === macro))
    return unknown ? `${unknown} não existe nesta plataforma` : null
}

/** Codifica o texto e preserva a sintaxe das macros, que a plataforma precisa reconhecer. */
function encodeValue(platform: LinkPlatform, value: string): string {
    const pattern = MACRO[platform]
    if (!pattern) return encodeURIComponent(value)
    const macros = value.match(pattern) ?? []
    return value.split(pattern).map(encodeURIComponent).flatMap((text, index) => [text, macros[index] ?? ""]).join("")
}

function paramName(pair: string): string {
    const raw = pair.split("=")[0]!
    try {
        return decodeURIComponent(raw.replace(/\+/g, " "))
    } catch {
        return raw
    }
}

export type LinkInput = { destino: string; plataforma: LinkPlatform } & Partial<Record<LinkField, string>>

/**
 * Monta o link sem reescrever o que já existe: os demais parâmetros, a codificação deles e o fragmento ficam como
 * estavam. Campo preenchido substitui o parâmetro de mesmo nome; campo vazio não mexe nele.
 */
export function buildCampaignLink({ destino, plataforma, ...values }: LinkInput): string {
    const [withoutHash, ...hash] = destino.trim().split("#")
    const [base, ...query] = withoutHash!.split("?")
    const edited = LINK_FIELDS.flatMap((field) => {
        const value = values[field]?.trim()
        return value ? [[LINK_PARAMS[field], encodeValue(plataforma, value)] as const] : []
    })
    const names = new Set<string>(edited.map(([name]) => name))
    const kept = query.join("?").split("&").filter((pair) => pair && !names.has(paramName(pair)))
    const search = [...kept, ...edited.map(([name, value]) => `${name}=${value}`)].join("&")
    return `${base}${search ? `?${search}` : ""}${hash.length ? `#${hash.join("#")}` : ""}`
}
