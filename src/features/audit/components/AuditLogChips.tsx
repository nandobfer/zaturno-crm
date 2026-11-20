"use client"

import { Tag } from "@/components/zaturno/tag"
import { ACTION_TAG_COLOR, getEntityConfig } from "../constants"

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
