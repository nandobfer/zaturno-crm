import { DomainError } from "@/lib/auth/company-route"
import { MCP_TOOLS } from "@/features/mcp/tools"
import type { McpToolDef } from "@/features/mcp/tools/define"
import type { AssistantFeatureSettings } from "@/features/ai/schemas"
import { ASSISTANT_DISCOVERY_TOOLS, ASSISTANT_RETIRED_TOOLS, ASSISTANT_TOOL_EXECUTE, ASSISTANT_TOOL_SEARCH } from "../constants"
import type { AssistantToolMetaDto } from "../tool-tree"

/**
 * Catálogo do Agente Assistente (ZC-20): FONTE ÚNICA com o MCP do Zaturno — as ferramentas do CRM são exatamente
 * `MCP_TOOLS` (ZC-19), mais as próprias do assistente (memórias e skills). Nenhuma definição de ferramenta do CRM
 * é duplicada aqui.
 */

/** Ferramentas próprias do assistente (memórias no Engramind e skills), montadas a cada turno. */
export const ASSISTANT_OWN_TOOLS: readonly AssistantToolMetaDto[] = [
    { name: "memorias_consultar", title: "Consultar memórias", description: "Procura nas memórias do assistente (globais, da empresa aberta e da pessoa).", group: "memorias", risk: "read", permissions: [] },
    { name: "memoria_ler", title: "Ler memória", description: "Lê uma memória pelo id.", group: "memorias", risk: "read", permissions: [] },
    { name: "memoria_lembrar", title: "Lembrar sobre a pessoa", description: "Guarda uma preferência ou fato útil da pessoa para as próximas conversas.", group: "memorias", risk: "write", permissions: [] },
    { name: "skill_carregar", title: "Carregar skill", description: "Lê as instruções de uma skill habilitada.", group: "skills", risk: "read", permissions: [] },
    { name: "skill_ler_arquivo", title: "Ler arquivo de skill", description: "Lê um arquivo de apoio de uma skill habilitada.", group: "skills", risk: "read", permissions: [] },
    // Tela da pessoa (ZC-24): só no assistente (o MCP não tem navegador).
    {
        name: "tela_consultar",
        title: "Consultar a tela",
        description: "Mostra a tela aberta pela pessoa: título, elementos visíveis que podem ser destacados e o passo do guia, se houver. Use só quando o pedido for sobre a tela.",
        group: "tela",
        risk: "read",
        permissions: [],
    },
    { name: "tela_destacar", title: "Destacar na tela", description: "Destaca elementos da tela aberta, com uma legenda curta, sem bloquear a tela.", group: "tela", risk: "write", permissions: [] },
    // Ferramentas sob demanda (ZC-88; proxy na ZC-91): sempre ligadas; só alcançam o que a pessoa pode usar no turno.
    {
        name: ASSISTANT_TOOL_SEARCH,
        title: "Procurar ferramentas",
        description:
            "Procura, entre as ferramentas que você pode usar, as que atendem a um pedido (consulta em poucas palavras e, opcionalmente, o domínio). Devolve o nome e o esquema de entrada de cada uma.",
        group: "ferramentas",
        risk: "read",
        permissions: [],
    },
    {
        name: ASSISTANT_TOOL_EXECUTE,
        title: "Executar ferramenta",
        description:
            "Executa uma ferramenta encontrada na busca: nome exato e a entrada seguindo o esquema devolvido. A confirmação, quando a ferramenta pede, aparece para a pessoa no chat.",
        group: "ferramentas",
        risk: "read",
        permissions: [],
    },
]

export const appToolMeta = (tool: McpToolDef): AssistantToolMetaDto => ({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    group: tool.dominio,
    risk: tool.risco,
    permissions: [...tool.permissoes],
})

export function assistantToolMetas(): AssistantToolMetaDto[] {
    return [...MCP_TOOLS.map(appToolMeta), ...ASSISTANT_OWN_TOOLS]
}

export const ASSISTANT_TOOL_NAMES: ReadonlySet<string> = new Set([...MCP_TOOLS.map((tool) => tool.name), ...ASSISTANT_OWN_TOOLS.map((tool) => tool.name)])

/**
 * Tira os nomes aposentados (ZC-91: `ferramentas_carregar`, `tela_elementos_listar`) das desligadas e dos ajustes de
 * confirmação: a configuração gravada antes continua salvando.
 */
export function withoutRetiredAssistantTools<T extends Pick<AssistantFeatureSettings, "disabledTools" | "confirmationOverrides">>(settings: T): T {
    const retired = new Set(ASSISTANT_RETIRED_TOOLS)
    return {
        ...settings,
        disabledTools: settings.disabledTools.filter((name) => !retired.has(name)),
        confirmationOverrides: Object.fromEntries(Object.entries(settings.confirmationOverrides).filter(([name]) => !retired.has(name))),
    }
}

/** Ferramenta desconhecida nas desligadas ou nos ajustes de confirmação → 400 (como o `normalizeOpexSettings`). */
export function assertKnownAssistantTools(settings: Pick<AssistantFeatureSettings, "disabledTools" | "confirmationOverrides">): void {
    const unknown = [...settings.disabledTools, ...Object.keys(settings.confirmationOverrides)].filter((name) => !ASSISTANT_TOOL_NAMES.has(name))
    if (unknown.length) throw new DomainError(400, `Ferramenta desconhecida: ${[...new Set(unknown)].join(", ")}`, "ASSISTANT_TOOL_NOT_FOUND")
    // Sem as meta-ferramentas o modo sob demanda não alcança nada além do núcleo (ZC-88).
    // Elas também nunca pedem confirmação própria: a confirmação é a da ferramenta real executada pela proxy.
    const locked = [...settings.disabledTools, ...Object.entries(settings.confirmationOverrides).filter(([, confirms]) => confirms).map(([name]) => name)].filter((name) => ASSISTANT_DISCOVERY_TOOLS.includes(name))
    if (locked.length) throw new DomainError(400, `Estas ferramentas ficam sempre ligadas: ${[...new Set(locked)].join(", ")}`, "ASSISTANT_TOOL_LOCKED")
    // A confirmação das irreversíveis não é desligável (AGENTS.md: confirmação explícita em ações críticas).
    const destructive = new Set(MCP_TOOLS.filter((tool) => tool.risco === "destructive").map((tool) => tool.name))
    const unlocked = Object.entries(settings.confirmationOverrides)
        .filter(([name, confirms]) => confirms === false && destructive.has(name))
        .map(([name]) => name)
    if (unlocked.length) throw new DomainError(400, `A confirmação de ações irreversíveis não pode ser desligada: ${unlocked.join(", ")}`, "ASSISTANT_CONFIRMATION_LOCKED")
}
