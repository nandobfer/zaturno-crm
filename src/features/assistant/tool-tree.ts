import { MCP_DOMAIN_LABELS, type McpDomain } from "@/features/mcp/constants"

/**
 * Árvore de ferramentas da aba do assistente (módulo PURO; cópia de `tool-tree.ts` do Agente Opex): grupos por
 * domínio, interruptor por ferramenta e "pede confirmação" (padrão: só as destrutivas).
 */

export type AssistantToolRisk = "read" | "write" | "destructive"

export interface AssistantToolMetaDto {
    name: string
    title: string
    description: string
    /** Domínio do MCP (`clientes`, `funil`…) ou grupo próprio do assistente (`memorias`, `skills`). */
    group: string
    risk: AssistantToolRisk
    /** Permissões (qualquer uma basta); vazio = qualquer pessoa logada. */
    permissions: string[]
}

export const ASSISTANT_OWN_GROUP_LABELS: Record<string, string> = {
    geral: "Geral (sempre disponível)",
    memorias: "Memórias do assistente",
    skills: "Skills",
}

export const groupLabelOf = (group: string) => ASSISTANT_OWN_GROUP_LABELS[group] ?? MCP_DOMAIN_LABELS[group as McpDomain] ?? group

/** Pede confirmação? Ajuste do administrador, senão o padrão pelo risco (só destrutivas). */
export function toolConfirms(tool: Pick<AssistantToolMetaDto, "name" | "risk">, overrides: Readonly<Record<string, boolean>>): boolean {
    return overrides[tool.name] ?? tool.risk === "destructive"
}

/** Grava só o que difere do padrão (o ajuste igual ao padrão sai da lista). */
export function nextConfirmationOverrides(tool: Pick<AssistantToolMetaDto, "name" | "risk">, overrides: Readonly<Record<string, boolean>>, confirms: boolean): Record<string, boolean> {
    const next = { ...overrides }
    if (confirms === (tool.risk === "destructive")) delete next[tool.name]
    else next[tool.name] = confirms
    return next
}

export interface AssistantToolGroupNode {
    group: string
    label: string
    tools: AssistantToolMetaDto[]
}

export function buildAssistantToolTree(tools: readonly AssistantToolMetaDto[]): AssistantToolGroupNode[] {
    const groups = new Map<string, AssistantToolMetaDto[]>()
    for (const tool of tools) groups.set(tool.group, [...(groups.get(tool.group) ?? []), tool])
    return [...groups.entries()].map(([group, items]) => ({ group, label: groupLabelOf(group), tools: items }))
}
