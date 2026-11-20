"use client"

import { Switch } from "@/components/ui/switch"
import { effectiveShowCancelled, useClientHistoryPreference, useSaveClientHistoryPreference } from "@/features/sales-settings/hooks/useClientHistoryPreference"

/**
 * "Mostrar canceladas" na linha das abas da página do cliente (só com a aba "Cotações e propostas").
 * Grava a preferência própria (vale em qualquer navegador); voltar ao valor do padrão da empresa
 * volta a seguir a empresa.
 */
export function ShowCancelledToggle() {
    const preference = useClientHistoryPreference()
    const save = useSaveClientHistoryPreference()
    return (
        <div className="flex items-center gap-2 text-sm">
            <span id="show-cancelled-label" className="text-xs text-muted-foreground">
                Mostrar canceladas
            </span>
            <Switch aria-labelledby="show-cancelled-label" checked={effectiveShowCancelled(preference.data)} disabled={save.isPending || !preference.data} onCheckedChange={(value) => save.save(value)} data-testid="show-cancelled" />
        </div>
    )
}
