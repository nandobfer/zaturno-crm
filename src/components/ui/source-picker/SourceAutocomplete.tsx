"use client"

import { useMemo, useState } from "react"
import { SearchPicker } from "@/components/crm/search-picker"
import { filterSourceEntries, flattenSourceOptions } from "./source-options"
import { SourceAddButton } from "./SourceAddButton"
import type { SourceEntry, SourceOptions, SourcePick } from "./types"

interface SourceAutocompleteProps {
    options: SourceOptions
    addLabel: string
    onPick: (source: SourcePick) => void
    onOpenChange?: (open: boolean) => void
    disabled?: boolean
    /** Popover dentro de `Dialog` precisa de `modal` (rolagem da lista pela roda do mouse). */
    modal?: boolean
}

/** Variação reduzida: "+" que abre uma busca entre todas as opções finais ("Cliente · Cidade"). */
export function SourceAutocomplete({ options, addLabel, onPick, onOpenChange, disabled, modal }: SourceAutocompleteProps) {
    const [open, setOpen] = useState(false)
    const entries = useMemo(() => flattenSourceOptions(options), [options])

    return (
        <SearchPicker<SourceEntry>
            trigger={<SourceAddButton label={addLabel} open={open} disabled={disabled} />}
            items={entries}
            getKey={(entry) => entry.key}
            renderItem={(entry) => (
                <>
                    <entry.icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                </>
            )}
            onPick={(entry) => onPick(entry.campo ? { tipo: entry.tipo, campo: entry.campo } : { tipo: entry.tipo })}
            filterItems={filterSourceEntries}
            onOpenChange={(next) => {
                setOpen(next)
                onOpenChange?.(next)
            }}
            disabled={disabled}
            modal={modal}
            placeholder="Buscar origem"
            searchLabel="Buscar origem"
            listLabel="Origens"
            emptyText="Nenhuma origem disponível"
            emptySearchText="Nenhuma origem encontrada"
        />
    )
}
