import { MCP_TOOLS } from "@/features/mcp/tools"
import type { McpToolDef } from "@/features/mcp/tools/define"
import { isCompanyPath, maskSecrets } from "@/features/mcp/tools/define"
import { runAppTool, type TurnIdentity, type TurnTool } from "./turn-tools"
import { ABOVE_CONSUMPTION_NOTICE, SPEND_ACTIONS, SPEND_ACTION_LABELS, formatBrl, type SpendAction } from "@/features/whatsapp/costs/constants"
import { spendLimitConsequence } from "@/features/whatsapp/costs/limit-consequence"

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

type ReadTool = (tool: McpToolDef, input: Record<string, unknown>, identity: TurnIdentity) => Promise<unknown>

/** Lê uma ferramenta de leitura como a pessoa; sem permissão ou com erro, `null`. */
const readAsPerson: ReadTool = async (tool, input, identity) => {
    const params = Object.fromEntries(Object.keys(tool.input.shape).filter((key) => key in input).map((key) => [key, input[key]]))
    if (tool.kind === "route" && isCompanyPath(tool.path) && typeof input.empresa === "string") params.empresa = input.empresa
    const result = await runAppTool(tool, params, identity).catch(() => null)
    if (!result?.ok) return null
    try {
        const parsed = JSON.parse(result.text) as Record<string, unknown>
        return parsed.data && typeof parsed.data === "object" ? parsed.data : parsed
    } catch {
        return null
    }
}

interface ResetOptionsRead {
    contato?: { nome?: string }
    precisaNumero?: boolean
    numeros?: Array<{ numero: string; rotulo: string; numeroExibicao: string | null; mensagens?: number; apagaMemorias?: boolean }>
    memorias?: { quantidade?: number | null }
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/**
 * Reset da conversa do contato (ZC-42): a rota de ação não tem detalhe pelo caminho, então o contato e o número
 * vêm da leitura das opções do próprio reset, e o cartão diz o número e se as memórias saem — sem ids.
 */
async function describeReset(head: string, input: Record<string, unknown>, identity: TurnIdentity, read: ReadTool): Promise<string> {
    const optionsTool = MCP_TOOLS.find((item) => item.name === "atendimento_conversa_reset_opcoes")
    const data = (optionsTool ? ((await read(optionsTool, input, identity)) as ResetOptionsRead | null) : null) ?? {}
    const nome = data.contato?.nome?.trim()
    const lines = [`${head}${nome ? `: ${clip(nome)}` : ""}`]
    // Sem escolha de número (empresa com um número, contato num só) o reset é total e o `numero` não conta.
    const numero = data.precisaNumero === false ? null : typeof input.numero === "string" ? input.numero : null
    const option = numero ? data.numeros?.find((item) => item.numero === numero) : undefined
    if (numero) {
        const fallback = numero === "todos" ? "Todos os números" : numero === "sem" ? "Conversas antigas sem número" : null
        const label = option ? (option.numeroExibicao && option.numeroExibicao !== option.rotulo ? `${option.rotulo} (${option.numeroExibicao})` : option.rotulo) : fallback
        if (label) lines.push(`Número: ${clip(label)}`)
    }
    // Consequência do que é irreversível: quantas mensagens e se (e quantas) memórias saem junto.
    const mensagens = option ? option.mensagens : data.precisaNumero === false ? data.numeros?.reduce((sum, item) => sum + (item.mensagens ?? 0), 0) : undefined
    if (typeof mensagens === "number") lines.push(`Mensagens apagadas: ${mensagens}`)
    const automatic = data.precisaNumero === false || option?.apagaMemorias === true
    const apaga = automatic ? true : typeof input.apagarMemorias === "boolean" ? input.apagarMemorias : null
    if (apaga !== null) {
        const quantidade = data.memorias?.quantidade
        const detail = apaga && typeof quantidade === "number" ? ` (${plural(quantidade, "memória", "memórias")})` : ""
        lines.push(`Apagar também as memórias do contato: ${apaga ? "sim" : "não"}${detail}`)
    }
    return lines.join("\n")
}

interface SpendCostsRead {
    limites?: { empresa?: { consumo?: number }; consumoPorNumero?: Record<string, number> }
}

/**
 * Limite mensal de gasto com WhatsApp (ZC-45): o cartão diz o escopo, o valor, o que acontece ao atingir e, se o valor
 * já foi ultrapassado no ciclo com uma ação que bloqueia, a consequência imediata (`spendLimitConsequence`).
 */
async function describeSpendLimit(head: string, input: Record<string, unknown>, identity: TurnIdentity, read: ReadTool): Promise<string> {
    const escopo = input.escopo === "numero" ? "numero" : "empresa"
    const numeroId = typeof input.numeroId === "string" ? input.numeroId : null
    const limite = typeof input.limite === "number" ? input.limite : null
    const aoAtingir = (SPEND_ACTIONS as readonly string[]).includes(String(input.aoAtingir)) ? (input.aoAtingir as SpendAction) : "so_avisar"
    const costsTool = MCP_TOOLS.find((item) => item.name === "configuracoes_whatsapp_custos")
    const consult = limite !== null && aoAtingir !== "so_avisar" && costsTool
    const data = (consult ? ((await read(costsTool, { empresa: input.empresa, numero: escopo === "numero" ? numeroId ?? undefined : undefined }, identity)) as SpendCostsRead | null) : null) ?? {}
    const consumo = escopo === "numero" ? (numeroId ? data.limites?.consumoPorNumero?.[numeroId] : undefined) : data.limites?.empresa?.consumo
    const lines = [head, `Escopo: ${escopo === "numero" ? "Número" : "Empresa (total)"}`, `Limite mensal: ${limite === null ? "sem limite" : formatBrl(limite)}`, `Ao atingir: ${SPEND_ACTION_LABELS[aoAtingir]}`]
    const consequence = typeof consumo === "number" ? spendLimitConsequence(escopo, limite, aoAtingir, consumo) : null
    if (consequence) lines.push(`${ABOVE_CONSUMPTION_NOTICE} ${consequence}`)
    else if (consult && typeof consumo !== "number") {
        const possible = spendLimitConsequence(escopo, limite, aoAtingir, limite ?? 0)
        lines.push(`Não foi possível conferir o consumo atual. Se o limite já tiver sido atingido: ${possible}`)
    }
    return lines.join("\n")
}

export async function describeAction(
    tool: Pick<TurnTool, "name" | "title" | "label">,
    input: Record<string, unknown>,
    identity: TurnIdentity,
    resolve: Resolve = resolveByDetail,
    read: ReadTool = readAsPerson,
): Promise<string> {
    if (tool.name === "atendimento_conversa_resetar") return describeReset(tool.title || tool.label, input, identity, read)
    if (tool.name === "configuracoes_whatsapp_limite_definir") return describeSpendLimit(tool.title || tool.label, input, identity, read)
    const app = MCP_TOOLS.find((item) => item.name === tool.name)
    // Segredo (token, App Secret) não entra no resumo: só o passo gravado já sai mascarado.
    const visible = maskSecrets(app, input)
    const detail = app ? detailToolFor(app) : null
    const target = detail ? await resolve(detail, visible, identity) : null
    const head = `${tool.title || tool.label}${target ? `: ${target}` : ""}`
    return [head, ...contentLines(visible, !app)].join("\n")
}
