"use client"

import type { LucideIcon } from "lucide-react"
import { ActionMenu, type ActionMenuItem } from "@/components/zaturno/action-menu"
import { Button } from "@/components/zaturno/button"

export interface ImportMenuOption {
    key: string
    icon: LucideIcon
    title: string
    description: string
    onSelect: () => void
}

export interface ImportMenuTemplate {
    key: string
    label: string
    onSelect: () => void
}

/**
 * Botão "Importar ▾" dos cabeçalhos das listas (produtos, clientes, ofertas): as importações da tela
 * com título e descrição e, separados, os modelos para baixar. Sem opções, não aparece. `size="sm"`
 * acompanha os botões pequenos dos painéis da Administração.
 */
export function ImportMenu({ options, templates = [], isImporting = false, size = "default" }: { options: ImportMenuOption[]; templates?: ImportMenuTemplate[]; isImporting?: boolean; size?: "default" | "sm" }) {
    if (options.length === 0) return null
    const items: ActionMenuItem[] = [
        ...options.map(({ icon, title, description, onSelect }) => ({ label: title, icon, description, onSelect })),
        ...(templates.length > 0 ? [{ type: "separator" as const }] : []),
        ...templates.map(({ label, onSelect }) => ({ label, icon: "download" as const, onSelect })),
    ]
    return (
        // O ActionMenu não é modal: o menu fecha sem travar o foco do diálogo que ele abre.
        <ActionMenu
            width="18rem"
            trigger={
                <Button size={size === "sm" ? "sm" : "md"} iconBefore="upload" iconAfter="chevron-down" disabled={isImporting} isLoading={isImporting} loadingLabel="Importando">
                    Importar
                </Button>
            }
            items={items}
        />
    )
}
