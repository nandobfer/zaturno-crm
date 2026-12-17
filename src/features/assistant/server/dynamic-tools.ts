import { z } from "zod"
import { cachedSchema, dynamicToolsPromptBlock, oneLineSummary, searchTools, type DynamicDomain, type DynamicToolEntry } from "@/lib/ai/dynamic-tools"
import { MCP_DOMAINS, MCP_DOMAIN_LABELS, MCP_DOMAIN_SUMMARIES } from "@/features/mcp/constants"
import { toolJsonSchema } from "@/features/mcp/tool-json-schema"
import type { AssistantFeatureSettings } from "@/features/ai/schemas"
import type { IAssistantMcpServer } from "@/lib/db/models/Assistant"
import { ASSISTANT_DISCOVERY_TOOLS, ASSISTANT_DYNAMIC_SEARCH_LIMIT, ASSISTANT_SEARCH_OUTPUT_BUDGET, ASSISTANT_TOOL_EXECUTE, ASSISTANT_TOOL_OUTPUT_MAX, ASSISTANT_TOOL_SEARCH } from "../constants"
import { json, ownTool, type ToolRunResult, type TurnTool } from "./turn-tools"

/**
 * Ponte do Agente Assistente com o núcleo genérico de ferramentas sob demanda (`src/lib/ai/dynamic-tools`).
 *
 * ZC-91 — lista FIXA com ferramenta-proxy: o provedor recebe sempre o mesmo núcleo mais `ferramentas_buscar` e
 * `ferramenta_executar`, na mesma ordem, durante toda a conversa. Nenhuma ferramenta entra ou sai da lista (a lista faz
 * parte do começo do prompt: mudá-la reprocessa o histórico inteiro sem cache). A busca devolve o esquema de entrada e a
 * proxy executa pelo nome qualquer ferramenta do conjunto permitido do turno.
 *
 * A política (perfil, desligadas, servidores externos liberados) já vem aplicada na lista de `TurnTool` do turno: aqui
 * só entra o que a pessoa pode usar, e nome desconhecido ou proibido recebe o mesmo erro.
 */

/** Grupos sempre presentes no modo sob demanda: conta/empresas/documentação, memórias, skills e tela. */
export const ASSISTANT_CORE_GROUPS: ReadonlySet<string> = new Set(["geral", "memorias", "skills", "tela"])
const CORE_DESCRIPTION = "conta, empresas, documentação do CRM, memórias, skills e a tela aberta"
const GENERAL_LABEL = "Geral"
export const TOOL_UNAVAILABLE_TEXT = "TOOL_UNAVAILABLE: ferramenta não encontrada ou indisponível para você."

export const isCoreTool = (tool: Pick<TurnTool, "name" | "group">) => ASSISTANT_CORE_GROUPS.has(tool.group) || ASSISTANT_DISCOVERY_TOOLS.includes(tool.name)

const domainOf = (tool: Pick<TurnTool, "group" | "domain">) => tool.domain ?? tool.group

function domainLabelOf(domain: string, servers: readonly IAssistantMcpServer[]): string {
    if (domain.startsWith("mcp:")) return servers.find((server) => `mcp:${server.slug}` === domain)?.name ?? "Serviço conectado"
    if (domain === "geral") return GENERAL_LABEL
    return MCP_DOMAIN_LABELS[domain as keyof typeof MCP_DOMAIN_LABELS] ?? domain
}

/** JSON Schema da ferramenta pela regra única do MCP (`toolJsonSchema`), guardado por processo quando há chave. */
export function turnToolSchema(tool: TurnTool): Record<string, unknown> {
    const convert = () => ("jsonSchema" in tool.modelInput ? tool.modelInput.jsonSchema : toolJsonSchema(tool.modelInput))
    return tool.schemaKey ? cachedSchema(tool.schemaKey, convert) : convert()
}

/** Entradas de busca (sem schema) das ferramentas do turno. */
export function dynamicEntriesOf(tools: readonly TurnTool[], servers: readonly IAssistantMcpServer[]): DynamicToolEntry[] {
    return tools.map((tool) => {
        const domain = domainOf(tool)
        const description = tool.searchDescription ?? tool.description.replace(/^\[[^\]]*\]\s*/, "")
        return { name: tool.name, title: tool.title, summary: tool.summary ?? oneLineSummary(description), description, domain, domainLabel: domainLabelOf(domain, servers), risk: tool.risk }
    })
}

/** Catálogo de domínios do prompt: ordem fixa de `MCP_DOMAINS`, depois os servidores externos; sem os do núcleo. */
export function domainsOf(tools: readonly TurnTool[], servers: readonly IAssistantMcpServer[]): DynamicDomain[] {
    const counts = new Map<string, number>()
    for (const tool of tools) if (!isCoreTool(tool)) counts.set(domainOf(tool), (counts.get(domainOf(tool)) ?? 0) + 1)
    const app = MCP_DOMAINS.filter((id) => counts.has(id)).map((id) => ({ id, label: MCP_DOMAIN_LABELS[id], summary: MCP_DOMAIN_SUMMARIES[id], count: counts.get(id)! }))
    const external = [...servers]
        .sort((a, b) => a.slug.localeCompare(b.slug))
        .map((server) => `mcp:${server.slug}`)
        .filter((id) => counts.has(id))
        .map((id) => {
            const server = servers.find((item) => `mcp:${item.slug}` === id)!
            return { id, label: server.name, summary: (server.description || "serviço conectado pelo administrador").replace(/\s+/g, " ").slice(0, 160), count: counts.get(id)! }
        })
    return [...app, ...external]
}

/** Tela aberta → domínio: só a preferência na ordem da busca, calculada no servidor (o modelo não é avisado). */
const SCREEN_DOMAINS: Record<string, string> = {
    "meu-dia": "meu_dia",
    dashboard: "dashboard",
    alertas: "alertas",
    carteira: "carteiras",
    carteiras: "carteiras",
    tarefas: "agenda",
    agenda: "agenda",
    funil: "funil",
    visitas: "visitas",
    atendimento: "atendimento",
    campanhas: "campanhas",
    ofertas: "ofertas",
    classificador: "classificador",
    produtos: "produtos",
    estoque: "estoque",
    clientes: "clientes",
    empresa: "empresas",
    empresas: "empresas",
    usuarios: "usuarios",
    perfis: "perfis",
    configuracoes: "configuracoes",
    auditoria: "auditoria",
}

export function screenDomainOf(caminho: string | null | undefined): string | null {
    // `/<empresa>/<tela>` ou `/administracao/<tela>`: nos dois casos o domínio vem do segundo segmento.
    const segment = (caminho ?? "").split("?")[0].split("/").filter(Boolean)[1]
    return segment ? (SCREEN_DOMAINS[segment] ?? null) : null
}

/** Chamada da proxy já resolvida: a ferramenta REAL com a entrada, ou o que volta ao modelo quando não dá para executar. */
export type ProxyCall = { ok: true; tool: TurnTool; args: Record<string, unknown> } | { ok: false; code: "TOOL_UNAVAILABLE" | "INVALID_INPUT"; output: unknown }

export interface AssistantDynamicTurn {
    /** As duas meta-ferramentas (entram no `ToolSet` depois do núcleo). */
    metaTools: TurnTool[]
    /** Núcleo + meta-ferramentas, na ordem fixa em que vão ao provedor. */
    coreNames: string[]
    domains: DynamicDomain[]
    promptBlock: string
    /** Ferramenta real alcançável pela proxy (nome permitido e com esquema), ou `null`. */
    resolve(name: unknown): TurnTool | null
    /** Confere a entrada da proxy (`{ nome, entrada }`) contra a ferramenta real. */
    prepareCall(input: unknown): ProxyCall
    metrics(): { buscas: number; execucoes: number; execucoesInvalidas: number }
}

export interface AssistantDynamicTurnInput {
    /** Todas as ferramentas permitidas no turno (CRM, próprias e externas), sem as meta-ferramentas. */
    tools: readonly TurnTool[]
    servers: readonly IAssistantMcpServer[]
    settings: Pick<AssistantFeatureSettings, "confirmationOverrides">
    /** Caminho da tela aberta: o domínio dele sobe na ordem da busca. */
    screenPath?: string | null
    /** Esquema convertido da ferramenta, ou `null` se não converte (fica fora da busca e da proxy). */
    schemaOf?: (tool: TurnTool) => Record<string, unknown> | null
    /**
     * Execução da ferramenta real pela proxy quando a meta-ferramenta roda sozinha (padrão: `tool.run`). O runner do turno
     * não usa este caminho: executa pelo mesmo helper das nativas (confirmação, arquivo, códigos).
     */
    execute?: (tool: TurnTool, args: Record<string, unknown>) => Promise<ToolRunResult>
}

type SearchHit = { nome: string; titulo: string; resumo: string; risco: string; esquema: Record<string, unknown> | null; aviso?: string; parte?: number; totalPartes?: number }

/** Teto real da resposta: abaixo do corte de saída das ferramentas (`ASSISTANT_TOOL_OUTPUT_MAX`), com folga. */
export const SEARCH_OUTPUT_HARD_LIMIT = ASSISTANT_TOOL_OUTPUT_MAX - 1_000

const SCHEMA_IN_PARTS = "esquema grande demais para vir junto: chame ferramentas_buscar com { nome } (e depois { nome, parte }) para ler o esquema por partes."
const OVER_BUDGET = "Mais ferramentas casaram, mas ficaram de fora pelo tamanho dos esquemas: refine a consulta, informe o domínio ou busque pelo nome."
/**
 * Máximo de partes que a leitura de um esquema anuncia: o MESMO teto do `parte` aceito pela busca, para nunca orientar
 * a ler uma parte que o próprio contrato recusa. Esquema que precisaria de mais partes não é anunciado.
 */
export const SCHEMA_MAX_PARTS = 100
const SCHEMA_UNREADABLE = "O esquema desta ferramenta é grande demais para ser lido aqui; não dá para usá-la por este caminho."
const NOTHING_FOUND = "Nada encontrado com esses termos. Tente outras palavras ou outro domínio."

/**
 * Monta a resposta da busca dentro do orçamento ANTES de serializar (o corte de saída das ferramentas quebraria o JSON
 * no meio de um esquema). O 1º resultado vem inteiro sempre que couber no teto real (`hard`); os seguintes entram
 * inteiros, na ordem, enquanto couberem no orçamento da lista (`soft`). Esquema que nem sozinho cabe no teto entra sem o
 * esquema, com o aviso de ler por partes (`ferramentas_buscar` com `nome`/`parte`); os que não cabem mais saem e a
 * resposta avisa.
 */
export function budgetedSearchResult(hits: readonly SearchHit[], soft = ASSISTANT_SEARCH_OUTPUT_BUDGET, hard = SEARCH_OUTPUT_HARD_LIMIT): { encontradas: SearchHit[]; aviso?: string } {
    const encontradas: SearchHit[] = []
    const reserve = JSON.stringify({ encontradas: [], aviso: OVER_BUDGET }).length
    let used = reserve
    let dropped = false
    for (const hit of hits) {
        const limit = encontradas.length === 0 ? hard : soft
        const full = JSON.stringify(hit).length + 1
        const entry = reserve + full <= hard ? hit : { ...hit, esquema: null, aviso: SCHEMA_IN_PARTS }
        const size = entry === hit ? full : JSON.stringify(entry).length + 1
        if (used + size > limit) {
            dropped = true
            continue
        }
        encontradas.push(entry)
        used += size
    }
    if (encontradas.length === 0 && !dropped) return { encontradas, aviso: NOTHING_FOUND }
    return { encontradas, ...(dropped ? { aviso: OVER_BUDGET } : {}) }
}

/**
 * Esquema em partes, cada uma um JSON Schema válido: as propriedades divididas em ordem para caber em `budget`, com o
 * `required` de cada parte restrito às suas propriedades. Esquema sem `properties`, ou cujos campos comuns (tudo fora
 * de `properties`/`required`, ex.: um `additionalProperties` grande) já não cabem numa parte, vira trechos do texto
 * JSON, na ordem. Custo LINEAR no tamanho do esquema: os campos comuns e cada propriedade são medidos uma vez só.
 * Com `maxParts`, para de dividir assim que passar dele (a busca só precisa saber se cabe).
 */
export function schemaParts(schema: Record<string, unknown>, budget = ASSISTANT_SEARCH_OUTPUT_BUDGET, maxParts = Infinity): Array<Record<string, unknown>> {
    const limit = budget - 500
    const properties = schema.properties && typeof schema.properties === "object" ? (schema.properties as Record<string, unknown>) : null
    // Sem propriedades fixas (ex.: só `additionalProperties`): não há o que paginar, vai em trechos do texto JSON.
    if (!properties || Object.keys(properties).length === 0) return textParts(schema, limit, maxParts)
    const required = Array.isArray(schema.required) ? (schema.required as string[]) : []
    const { properties: _all, required: _required, ...rest } = schema
    void _all
    void _required
    // Campos comuns medidos UMA vez (com `properties: {}` e um `required` vazio de folga): se já não cabem, trechos.
    const base = JSON.stringify({ ...rest, properties: {}, required: [] }).length
    if (base >= limit) return textParts(schema, limit, maxParts)
    const requiredSet = new Set(required)
    const pageOf = (names: string[]) => ({ ...rest, properties: Object.fromEntries(names.map((name) => [name, properties[name]])), ...(names.some((name) => requiredSet.has(name)) ? { required: required.filter((name) => names.includes(name)) } : {}) })
    // Tamanho de cada entrada `"nome":valor,` mais o nome no `required`, se for obrigatório — medido uma vez, para
    // TODAS as propriedades antes de paginar: o formato definitivo (páginas ou trechos) não depende de `maxParts`.
    const names = Object.keys(properties)
    const entries = names.map((name) => JSON.stringify(name).length + JSON.stringify(properties[name] ?? null).length + 2 + (requiredSet.has(name) ? JSON.stringify(name).length + 1 : 0))
    // Uma propriedade sozinha maior que a parte: o esquema inteiro vai em trechos do texto JSON, reconstituíveis.
    if (entries.some((entry) => base + entry > limit)) return textParts(schema, limit, maxParts)
    const pages: string[][] = []
    let current: string[] = []
    let size = base
    for (const [index, name] of names.entries()) {
        const entry = entries[index]!
        if (current.length && size + entry > limit) {
            pages.push(current)
            if (pages.length > maxParts) return pages.map(pageOf)
            current = []
            size = base
        }
        current.push(name)
        size += entry
    }
    if (current.length) pages.push(current)
    return pages.map(pageOf)
}

/**
 * Trechos do texto JSON do esquema, na ordem (juntos, `JSON.parse` devolve o esquema). Cada trecho é medido já
 * serializado (as aspas escapadas contam), para a parte nunca passar de `limit`. Para depois de `maxParts` + 1.
 */
function textParts(schema: Record<string, unknown>, limit: number, maxParts = Infinity): Array<Record<string, unknown>> {
    const text = JSON.stringify(schema)
    const parts: Array<Record<string, unknown>> = []
    let offset = 0
    while (offset < text.length && parts.length <= maxParts) {
        let size = Math.min(limit, text.length - offset)
        while (size > 1 && JSON.stringify({ trecho: text.slice(offset, offset + size) }).length > limit) size = Math.floor(size * 0.8)
        parts.push({ trecho: text.slice(offset, offset + size) })
        offset += size
    }
    return parts
}

const safeSchema = (tool: TurnTool): Record<string, unknown> | null => {
    try {
        return turnToolSchema(tool)
    } catch {
        return null
    }
}

export function createAssistantDynamicTurn(input: AssistantDynamicTurnInput): AssistantDynamicTurn {
    const schemaOf = input.schemaOf ?? safeSchema
    const reserved = new Set(ASSISTANT_DISCOVERY_TOOLS)
    const pool = new Map(input.tools.filter((tool) => !reserved.has(tool.name)).map((tool) => [tool.name, tool]))
    const entries = dynamicEntriesOf([...pool.values()], input.servers)
    const preferred = screenDomainOf(input.screenPath)
    let buscas = 0
    let execucoes = 0
    let execucoesInvalidas = 0

    const resolve = (name: unknown): TurnTool | null => {
        if (typeof name !== "string") return null
        const tool = pool.get(name)
        return tool && schemaOf(tool) ? tool : null
    }

    const prepareCall = (raw: unknown): ProxyCall => {
        execucoes++
        const args = (raw && typeof raw === "object" ? raw : {}) as { nome?: unknown; entrada?: unknown }
        const tool = resolve(args.nome)
        if (!tool) {
            execucoesInvalidas++
            return { ok: false, code: "TOOL_UNAVAILABLE", output: { erro: TOOL_UNAVAILABLE_TEXT } }
        }
        const entrada = args.entrada ?? {}
        const invalid = (campos: { campo: string; mensagem: string }[]): ProxyCall => {
            execucoesInvalidas++
            return { ok: false, code: "INVALID_INPUT", output: { erro: "INVALID_INPUT", campos, esquema: schemaOf(tool) } }
        }
        if (typeof entrada !== "object" || entrada === null || Array.isArray(entrada)) return invalid([{ campo: "entrada", mensagem: "a entrada precisa ser um objeto" }])
        // Ferramentas de MCP externo não têm Zod: o servidor externo valida (o erro volta como MCP_ERROR).
        if (!("jsonSchema" in tool.modelInput)) {
            const parsed = tool.modelInput.safeParse(entrada)
            if (!parsed.success) return invalid(parsed.error.issues.map((issue) => ({ campo: issue.path.join(".") || "entrada", mensagem: issue.message })))
        }
        return { ok: true, tool, args: entrada as Record<string, unknown> }
    }

    /** Esquema de uma ferramenta pelo nome: inteiro se couber no teto real, senão a parte pedida. */
    const schemaByName = (name: string, part: number): { encontradas: SearchHit[]; aviso?: string } => {
        const tool = resolve(name)
        const esquema = tool ? schemaOf(tool) : null
        if (!tool || !esquema) return { encontradas: [], aviso: NOTHING_FOUND }
        const entry = (() => {
            const hit = entries.find((item) => item.name === tool.name)!
            return { nome: tool.name, titulo: hit.title, resumo: hit.summary, risco: hit.risk }
        })()
        const whole = budgetedSearchResult([{ ...entry, esquema }])
        if (whole.encontradas[0]?.esquema) return whole
        const parts = schemaParts(esquema)
        if (parts.length === 0) return { encontradas: [], aviso: "O esquema desta ferramenta não pôde ser lido agora." }
        if (parts.length > SCHEMA_MAX_PARTS) return { encontradas: [], aviso: SCHEMA_UNREADABLE }
        const index = Math.min(Math.max(part, 1), parts.length)
        const inText = "trecho" in parts[0]!
        const how = inText ? "junte os trechos de todas as partes, na ordem, para ter o JSON do esquema" : "os obrigatórios de cada parte estão em required"
        const aviso = index < parts.length ? `Esquema em ${parts.length} partes: esta é a ${index}. Leia as outras com { nome, parte } antes de executar; ${how}.` : `Esquema em ${parts.length} partes: esta é a última; ${how}.`
        const result = { encontradas: [{ ...entry, esquema: parts[index - 1]!, parte: index, totalPartes: parts.length }], aviso }
        // Conferência final do tamanho serializado: nunca entregar algo que o corte de saída truncaria.
        return JSON.stringify(result).length <= SEARCH_OUTPUT_HARD_LIMIT ? result : { encontradas: [], aviso: "O esquema desta ferramenta não pôde ser lido agora." }
    }

    const metaTools = [
        ownTool(
            ASSISTANT_TOOL_SEARCH,
            {},
            z.object({
                consulta: z.string().trim().min(2).max(200).optional().describe("O que a pessoa pediu, em poucas palavras (ex.: \"criar tarefa\", \"campanhas agendadas\")"),
                dominio: z.string().trim().min(2).max(80).optional().describe("Domínio do catálogo para restringir a busca (opcional)"),
                nome: z.string().trim().min(1).max(200).optional().describe("Nome exato de uma ferramenta, para ler o esquema dela (inteiro ou por partes)"),
                parte: z.number().int().min(1).max(SCHEMA_MAX_PARTS).optional().describe("Parte do esquema a ler, quando a busca pelo nome avisar que ele vem em partes"),
            }),
            async (args) => {
                buscas++
                if (typeof args.nome === "string" && args.nome.trim()) return json(schemaByName(args.nome.trim(), typeof args.parte === "number" ? args.parte : 1))
                if (typeof args.consulta !== "string" || !args.consulta.trim()) return json({ encontradas: [], aviso: "Informe a consulta (o que a pessoa pediu) ou o nome exato da ferramenta." })
                const hits = searchTools(entries, { consulta: String(args.consulta ?? ""), dominio: typeof args.dominio === "string" ? args.dominio : null, preferirDominio: preferred, limite: ASSISTANT_DYNAMIC_SEARCH_LIMIT * 2 })
                const found = hits
                    .map((hit) => ({ hit, esquema: resolve(hit.name) ? schemaOf(pool.get(hit.name)!) : null }))
                    .filter((item) => item.esquema)
                    .slice(0, ASSISTANT_DYNAMIC_SEARCH_LIMIT)
                    .map(({ hit, esquema }) => ({ nome: hit.name, titulo: hit.title, resumo: hit.summary, risco: hit.risk, esquema }))
                const result = budgetedSearchResult(found)
                // Só anuncia "ler por partes" quando cabe no máximo de partes aceito pelo `parte`.
                const encontradas = result.encontradas.map((hit) => (hit.esquema === null && hit.aviso === SCHEMA_IN_PARTS && schemaParts(schemaOf(pool.get(hit.nome)!)!, undefined, SCHEMA_MAX_PARTS).length > SCHEMA_MAX_PARTS ? { ...hit, aviso: SCHEMA_UNREADABLE } : hit))
                return json({ ...result, encontradas })
            },
        ),
        ownTool(
            ASSISTANT_TOOL_EXECUTE,
            {},
            z.object({
                nome: z.string().trim().min(1).max(200).describe("Nome exato da ferramenta, vindo da busca"),
                entrada: z.record(z.string(), z.unknown()).describe("Entrada da ferramenta, seguindo o esquema devolvido pela busca"),
            }),
            async (args) => {
                const call = prepareCall(args)
                if (!call.ok) return { ok: false, code: call.code, text: JSON.stringify(call.output) }
                return (input.execute ?? ((tool, entrada) => tool.run(entrada)))(call.tool, call.args)
            },
        ),
    ]
    const ordered = [...input.tools.filter((tool) => !reserved.has(tool.name) && isCoreTool(tool)), ...metaTools]
    const domains = domainsOf([...pool.values()], input.servers)
    return {
        metaTools,
        coreNames: ordered.map((tool) => tool.name),
        domains,
        promptBlock: dynamicToolsPromptBlock({ domains, coreDescription: CORE_DESCRIPTION, searchTool: ASSISTANT_TOOL_SEARCH, executeTool: ASSISTANT_TOOL_EXECUTE }),
        resolve,
        prepareCall,
        metrics: () => ({ buscas, execucoes, execucoesInvalidas }),
    }
}
