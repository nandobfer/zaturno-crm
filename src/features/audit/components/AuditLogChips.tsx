"use client"

import { Tag } from "@/components/zaturno/tag"
import { ACTION_TAG_COLOR, getEntityConfig } from "../constants"
import type { AuditOriginDto } from "../types"

export function ActionChip({ action, className }: { action: string; className?: string }) {
    return (
        <Tag color={ACTION_TAG_COLOR[action.toUpperCase()] ?? "gray"} className={className}>
            {action.replace("_", " ")}
        </Tag>
    )
}

export function EntityChip({ entity, className }: { entity: string; className?: string }) {
    const config = getEntityConfig(entity)
    return (
        <Tag color={config.color} className={className}>
            {config.label}
        </Tag>
    )
}

/** Selo "via MCP" (token pessoal, ZC-19) ou "via Assistente" (Agente Assistente, ZC-20) das ações feitas por agentes. */
export function OriginChip({ origem, className }: { origem?: AuditOriginDto | null; className?: string }) {
    if (!origem) return null
    return (
        <Tag color="purple" className={className}>
            {origem.canal === "assistente" ? "via Assistente" : `via MCP · ${origem.tokenPrefixo}`}
        </Tag>
    )
}
