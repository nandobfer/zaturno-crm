import { z } from "zod"
import type { ConnectorCapability } from "../constants"

/**
 * Painéis da ficha por empresa (ADR 0002, fase 5): ligar/desligar e ordem, gravados na fonte dona
 * dos clientes (`data_sources.parametros.paineis`). Módulo puro, usado no servidor e no cliente.
 */

export const PANELS = ["compras", "credito", "frota"] as const satisfies readonly ConnectorCapability[]

export const PANEL_LABEL: Record<ConnectorCapability, string> = {
    compras: "Histórico de compras",
    credito: "Crédito do cliente",
    frota: "Frota",
}

export const PANEL_DESCRIPTION: Record<ConnectorCapability, string> = {
    compras: "Total e notas dos últimos 12 meses e as últimas compras",
    credito: "Limite, títulos vencidos e a vencer",
    frota: "Veículos do cliente conhecidos pelo grupo",
}

export interface PanelSetting {
    painel: ConnectorCapability
    ativo: boolean
}

export const clientPanelsSchema = z.object({
    paineis: z.array(z.object({ painel: z.enum(PANELS), ativo: z.boolean() })).max(PANELS.length),
})
export type ClientPanelsInput = z.infer<typeof clientPanelsSchema>

/**
 * Painéis na ordem da empresa: os gravados que o conector oferece e, no fim, os que ele passou a
 * oferecer (ligados). Sem configuração, todos ligados na ordem do conector.
 */
export function resolvePanels(offered: readonly ConnectorCapability[], saved: unknown): PanelSetting[] {
    const out: PanelSetting[] = []
    for (const item of Array.isArray(saved) ? saved : []) {
        const { painel, ativo } = (item ?? {}) as { painel?: unknown; ativo?: unknown }
        if (offered.includes(painel as ConnectorCapability) && !out.some((setting) => setting.painel === painel)) out.push({ painel: painel as ConnectorCapability, ativo: ativo !== false })
    }
    for (const painel of offered) if (!out.some((setting) => setting.painel === painel)) out.push({ painel, ativo: true })
    return out
}

/** Painéis ligados, na ordem da empresa. */
export const enabledPanels = (settings: readonly PanelSetting[]): ConnectorCapability[] => settings.filter((setting) => setting.ativo).map((setting) => setting.painel)
