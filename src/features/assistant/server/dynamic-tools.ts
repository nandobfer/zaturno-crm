import { z } from "zod"
import { createDynamicToolsController, dynamicToolsPromptBlock, oneLineSummary, type DynamicDomain, type DynamicToolEntry, type DynamicToolsController, type LoadedTool } from "@/lib/ai/dynamic-tools"
import { MCP_DOMAINS, MCP_DOMAIN_LABELS, MCP_DOMAIN_SUMMARIES } from "@/features/mcp/constants"
import type { AssistantFeatureSettings } from "@/features/ai/schemas"
import type { IAssistantMcpServer } from "@/lib/db/models/Assistant"
import type { ScreenContext } from "@/features/guides/types"
import {
    ASSISTANT_DISCOVERY_TOOLS,
    ASSISTANT_DYNAMIC_MAX_LOADS_PER_TURN,
    ASSISTANT_DYNAMIC_SEARCH_AUTOLOAD,
    ASSISTANT_DYNAMIC_SEARCH_LIMIT,
    ASSISTANT_DYNAMIC_TOOLS_CAP,
    ASSISTANT_TOOL_LOAD,
    ASSISTANT_TOOL_SEARCH,
} from "../constants"
import { fail, json, ownTool, type TurnTool } from "./turn-tools"

/**
 * Ponte do Agente Assistente com o núcleo genérico de ferramentas sob demanda (`src/lib/ai/dynamic-tools`, ZC-88):
 * núcleo sempre presente, entradas de busca, catálogo de domínios do prompt e as duas meta-ferramentas. A política
 * (perfil, desligadas, servidores externos liberados) já vem aplicada na lista de `TurnTool` do turno: aqui só entra o
 * que a pessoa pode usar.
 */

/** Grupos sempre presentes no modo sob demanda: conta/empresas/documentação, memórias, skills e tela. */
export const ASSISTANT_CORE_GROUPS: ReadonlySet<string> = new Set(["geral", "memorias", "skills", "tela"])
const CORE_DESCRIPTION = "conta, empresas, documentação do CRM, memórias, skills e a tela aberta"
const GENERAL_LABEL = "Geral"
const UNAVAILABLE = "não encontrada ou indisponível para você"

export const isCoreTool = (tool: Pick<TurnTool, "name" | "group">) => ASSISTANT_CORE_GROUPS.has(tool.group) || ASSISTANT_DISCOVERY_TOOLS.includes(tool.name)

const domainOf = (tool: Pick<TurnTool, "group" | "domain">) => tool.domain ?? tool.group

function domainLabelOf(domain: string, servers: readonly IAssistantMcpServer[]): string {
    if (domain.startsWith("mcp:")) return servers.find((server) => `mcp:${server.slug}` === domain)?.name ?? "Serviço conectado"
    if (domain === "geral") return GENERAL_LABEL
    return MCP_DOMAIN_LABELS[domain as keyof typeof MCP_DOMAIN_LABELS] ?? domain
}

/** Entradas de busca (sem schema) de TODAS as ferramentas do turno. */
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

/** Tela aberta → domínio (D3): só a dica no contexto do turno, sem carregar nada. */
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

/** Linha do contexto do turno (fim da mensagem da pessoa) com o domínio da tela, se a pessoa tiver ferramentas nele. */
export function screenDomainHint(tela: ScreenContext | null | undefined, domains: readonly DynamicDomain[]): string {
    const id = screenDomainOf(tela?.caminho)
    const domain = id ? domains.find((item) => item.id === id) : null
    return domain ? `Domínio da tela aberta: ${domain.label} (${domain.id}). Se o pedido for sobre esta tela, procure ferramentas nele primeiro.` : ""
}

export interface AssistantDynamicTurn {
    controller: DynamicToolsController
    /** As duas meta-ferramentas (entram no `ToolSet` e no núcleo). */
    metaTools: TurnTool[]
    /** Núcleo na ordem fixa em que vai ao provedor. */
    coreNames: string[]
    domains: DynamicDomain[]
    promptBlock: string
}

export interface AssistantDynamicTurnInput {
    /** Todas as ferramentas permitidas no turno (CRM, próprias e externas), sem as meta-ferramentas. */
    tools: readonly TurnTool[]
    servers: readonly IAssistantMcpServer[]
    persisted: readonly LoadedTool[]
    settings: Pick<AssistantFeatureSettings, "confirmationOverrides">
    canActivate?: (name: string) => boolean
}

export function createAssistantDynamicTurn(input: AssistantDynamicTurnInput): AssistantDynamicTurn {
    let controller: DynamicToolsController | null = null
    const ctl = () => controller!
    const metaTools = [
        ownTool(
            ASSISTANT_TOOL_SEARCH,
            input.settings.confirmationOverrides,
            z.object({
                consulta: z.string().trim().min(2).max(200).describe("O que a pessoa pediu, em poucas palavras (ex.: \"criar tarefa\", \"campanhas agendadas\")"),
                dominio: z.string().trim().min(2).max(80).optional().describe("Domínio do catálogo para restringir a busca (opcional)"),
            }),
            async (args) => {
                const result = ctl().search({ consulta: String(args.consulta ?? ""), dominio: typeof args.dominio === "string" ? args.dominio : null })
                return json({
                    encontradas: result.found.map((hit) => ({ nome: hit.name, titulo: hit.title, resumo: hit.summary, risco: hit.risk })),
                    carregadas: result.loaded,
                    ...(result.found.length === 0 ? { aviso: "Nada encontrado com esses termos. Tente outras palavras ou outro domínio." } : {}),
                    ...(result.limitReached ? { aviso: "Limite de ferramentas novas nesta resposta: siga com as que já estão disponíveis." } : {}),
                })
            },
        ),
        ownTool(
            ASSISTANT_TOOL_LOAD,
            input.settings.confirmationOverrides,
            z.object({ nomes: z.array(z.string().trim().min(1).max(200)).min(1).max(20).describe("Nomes exatos das ferramentas, vistos numa busca") }),
            async (args) => {
                const names = Array.isArray(args.nomes) ? args.nomes.map(String) : []
                const result = ctl().load(names)
                const fresh = result.loaded.length
                if (result.limitReached && fresh === 0) return fail("TOOL_LOAD_LIMIT", "limite de ferramentas novas nesta resposta; siga com as que já estão disponíveis.")
                return json({
                    carregadas: result.loaded,
                    indisponiveis: result.unavailable.map((nome) => ({ nome, motivo: UNAVAILABLE })),
                    ...(result.limitReached ? { aviso: "Limite de ferramentas novas nesta resposta: nem todas foram carregadas." } : {}),
                })
            },
        ),
    ]
    const all = [...input.tools, ...metaTools]
    const coreNames = all.filter(isCoreTool).map((tool) => tool.name)
    controller = createDynamicToolsController({
        entries: dynamicEntriesOf(input.tools, input.servers),
        coreNames,
        persisted: input.persisted,
        config: { cap: ASSISTANT_DYNAMIC_TOOLS_CAP, maxLoadsPerTurn: ASSISTANT_DYNAMIC_MAX_LOADS_PER_TURN, searchLimit: ASSISTANT_DYNAMIC_SEARCH_LIMIT, autoLoadOnSearch: ASSISTANT_DYNAMIC_SEARCH_AUTOLOAD },
        ...(input.canActivate ? { canActivate: input.canActivate } : {}),
    })
    const domains = domainsOf(input.tools, input.servers)
    return {
        controller,
        metaTools,
        coreNames,
        domains,
        promptBlock: dynamicToolsPromptBlock({ domains, coreDescription: CORE_DESCRIPTION, searchTool: ASSISTANT_TOOL_SEARCH, loadTool: ASSISTANT_TOOL_LOAD }),
    }
}
