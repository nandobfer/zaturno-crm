import Fuse from "fuse.js"
import { MCP_DOMAIN_LABELS, type McpDomain } from "@/features/mcp/constants"
import { ASSISTANT_DISCOVERY_TOOLS } from "./constants"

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
    tela: "Tela da pessoa (destaques)",
    ferramentas: "Descoberta de ferramentas",
}

/** Sempre ligada (as meta-ferramentas do modo sob demanda, ZC-88): o interruptor fica travado e desligar é recusado. */
export const enableLocked = (tool: Pick<AssistantToolMetaDto, "name">) => ASSISTANT_DISCOVERY_TOOLS.includes(tool.name)

export const groupLabelOf = (group: string) => ASSISTANT_OWN_GROUP_LABELS[group] ?? MCP_DOMAIN_LABELS[group as McpDomain] ?? group

/**
 * Pede confirmação? As irreversíveis (`destructive`: excluir, enviar ao cliente, disparar/abortar campanha) SEMPRE
 * pedem — o ajuste do administrador não as desliga. As demais seguem o ajuste (padrão: não pedem).
 */
export function toolConfirms(tool: Pick<AssistantToolMetaDto, "name" | "risk">, overrides: Readonly<Record<string, boolean>>): boolean {
    if (tool.risk === "destructive") return true
    // As meta-ferramentas do modo sob demanda nunca pedem: não há execução confirmada para elas (ZC-88).
    if (enableLocked(tool)) return false
    return overrides[tool.name] ?? false
}

/** A confirmação desta ferramenta é travada (não desligável)? */
export const confirmationLocked = (tool: Pick<AssistantToolMetaDto, "risk">) => tool.risk === "destructive"

/** Grava só o que difere do padrão (o ajuste igual ao padrão sai da lista). */
export function nextConfirmationOverrides(tool: Pick<AssistantToolMetaDto, "name" | "risk">, overrides: Readonly<Record<string, boolean>>, confirms: boolean): Record<string, boolean> {
    const next = { ...overrides }
    if (confirmationLocked(tool) || enableLocked(tool) || confirms === false) delete next[tool.name]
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

/**
 * Árvore filtrada pela busca (ZC-28): procura no título, na descrição e no rótulo do grupo, tolerando erro de
 * digitação (fuse.js). Sem termo, a árvore volta inteira; grupos sem resultado somem e a ordem é preservada.
 */
export function filterAssistantToolTree(tree: readonly AssistantToolGroupNode[], query: string): AssistantToolGroupNode[] {
    const term = query.trim()
    if (!term) return [...tree]
    const entries = tree.flatMap((node) => node.tools.map((tool) => ({ tool, group: node.group, label: node.label })))
    const fuse = new Fuse(entries, { keys: ["tool.title", "tool.description", "tool.name", "label"], threshold: 0.35, ignoreLocation: true })
    const found = new Set(fuse.search(term).map((hit) => hit.item.tool.name))
    return tree.map((node) => ({ ...node, tools: node.tools.filter((tool) => found.has(tool.name)) })).filter((node) => node.tools.length > 0)
}
