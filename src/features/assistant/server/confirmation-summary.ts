import { MCP_TOOLS } from "@/features/mcp/tools"
import type { McpToolDef } from "@/features/mcp/tools/define"
import { maskSecrets } from "@/features/mcp/tools/define"
import { runAppTool, type TurnIdentity, type TurnTool } from "./turn-tools"

/**
 * Resumo humano da ação a confirmar, montado NO SERVIDOR a partir da entrada que será executada (não do texto do
 * modelo): o título da ferramenta, o nome do alvo resolvido pela ferramenta de detalhe do mesmo recurso (o
 * produto, a campanha, o cliente, a conversa) e o conteúdo que sai (mensagem, legenda, modelo…). Sem JSON nem ids.
 */

const CONTENT_FIELDS: Record<string, string> = {
    texto: "Mensagem",
    legenda: "Legenda",
    observacao: "Observação",
    justificativa: "Justificativa",
    emoji: "Reação",
    templateName: "Modelo de mensagem",
    uf: "UF",
    vigenteDesde: "Vigente desde",
    prazoDias: "Validade (dias)",
    // ZC-28: o que a tela confirmava num diálogo próprio aparece no cartão.
    ativo: "Ligado",
    confirmarTroca: "Trocar o número (os próximos envios sairão do novo número)",
    confirmarConversas: "Passar as conversas em andamento ao vendedor de cada cliente ou ao Bolsão",
}

const NAME_KEYS = ["nome", "name", "titulo", "title", "nomeFantasia", "razaoSocial", "contatoNome", "codigo"]
const MAX_VALUE = 280

const clip = (text: string) => {
    const clean = text.replace(/\s+/g, " ").trim()
    return clean.length > MAX_VALUE ? `${clean.slice(0, MAX_VALUE - 1)}…` : clean
}

/** Primeiro nome legível no detalhe (no topo ou um nível abaixo, ex.: `contato.nome`). */
export function nameOf(value: unknown): string | null {
    if (!value || typeof value !== "object") return null
    const record = value as Record<string, unknown>
    const root = record.data && typeof record.data === "object" && !Array.isArray(record.data) ? (record.data as Record<string, unknown>) : record
    for (const key of NAME_KEYS) if (typeof root[key] === "string" && (root[key] as string).trim()) return clip(root[key] as string)
    for (const inner of Object.values(root)) {
        if (!inner || typeof inner !== "object" || Array.isArray(inner)) continue
        for (const key of NAME_KEYS) {
            const candidate = (inner as Record<string, unknown>)[key]
            if (typeof candidate === "string" && candidate.trim()) return clip(candidate)
        }
    }
    return null
}

/** Ferramenta de detalhe (GET) do recurso mais específico do caminho da ação, ex.: `/[slug]/products/[id]`. */
export function detailToolFor(tool: McpToolDef): McpToolDef | null {
    if (tool.kind !== "route") return null
    const segments = tool.path.split("/")
    for (let end = segments.length; end > 1; end--) {
        const prefix = segments.slice(0, end).join("/")
        if (!/\[[a-zA-Z]+\]$/.test(prefix)) continue
        const read = MCP_TOOLS.find((item) => item.kind === "route" && item.method === "GET" && item.path === prefix && item.risco === "read")
        if (read) return read
    }
    return null
}

type Resolve = (detail: McpToolDef, input: Record<string, unknown>, identity: TurnIdentity) => Promise<string | null>

/** Lê o detalhe como a pessoa (mesmo caminho do turno); sem permissão ou com erro, sem nome. */
const resolveByDetail: Resolve = async (detail, input, identity) => {
    const params = Object.fromEntries(Object.keys(detail.input.shape).filter((key) => key in input).map((key) => [key, input[key]]))
    const result = await runAppTool(detail, params, identity).catch(() => null)
    if (!result?.ok) return null
    try {
        return nameOf(JSON.parse(result.text))
    } catch {
        return null
    }
}

function contentLines(input: Record<string, unknown>, external: boolean): string[] {
    const lines: string[] = []
    for (const [key, value] of Object.entries(input)) {        const label = CONTENT_FIELDS[key] ?? (external ? key.replace(/[_-]+/g, " ").replace(/^./, (char) => char.toUpperCase()) : null)
        if (!label) continue
        if (typeof value === "string" && value.trim() && !/^[a-f0-9]{24}$/i.test(value)) lines.push(`${label}: “${clip(value)}”`)
        else if (typeof value === "number" || typeof value === "boolean") lines.push(`${label}: ${typeof value === "boolean" ? (value ? "sim" : "não") : value}`)
    }
    return lines
}

export async function describeAction(tool: Pick<TurnTool, "name" | "title" | "label">, input: Record<string, unknown>, identity: TurnIdentity, resolve: Resolve = resolveByDetail): Promise<string> {
    const app = MCP_TOOLS.find((item) => item.name === tool.name)
    // Segredo (token, App Secret) não entra no resumo: só o passo gravado já sai mascarado.
    const visible = maskSecrets(app, input)
    const detail = app ? detailToolFor(app) : null
    const target = detail ? await resolve(detail, visible, identity) : null
    const head = `${tool.title || tool.label}${target ? `: ${target}` : ""}`
    return [head, ...contentLines(visible, !app)].join("\n")
}
