"use client"

import type { KeyboardEvent, MouseEvent } from "react"
import { ChevronRight, Download, Eye } from "lucide-react"
import { IconAction } from "@/components/crm/icon-action"
import { cn } from "@/lib/utils"
import { inGender } from "../../constants"
import type { ClientDocumentDto } from "../../types"
import { documentName, formatDay, sentOrCreatedAt } from "../../utils/client-history"
import { DocumentStatusCell } from "./DocumentStatusCell"

/** Colunas da tabela: documento, filial, envio, vencimento, vendedor, status e ações. */
export const HISTORY_COLUMNS = ["minmax(0,1.8fr)", "minmax(0,1fr)", "minmax(0,0.9fr)", "minmax(0,0.9fr)", "minmax(0,1fr)", "minmax(0,1.3fr)", "5rem"].join(" ")
export const HISTORY_GRID = "grid items-center gap-3 px-3"

export interface ClientHistoryRowActions {
    onView: (doc: ClientDocumentDto) => void
    /** `null` = sem permissão de baixar este tipo. */
    onDownload: ((doc: ClientDocumentDto) => void) | null
    /** `null` = sem acesso ao funil: a linha não é clicável. */
    onOpenFunnel: (() => void) | null
}

interface ClientHistoryRowProps {
    doc: ClientDocumentDto
    actions: ClientHistoryRowActions
    /** Linha de versão anterior (recuada e esmaecida). */
    version?: boolean
    /** Grupo com versões anteriores: mostra o chevron. */
    expandable?: { expanded: boolean; count: number; onToggle: () => void }
}

const stop = (event: MouseEvent | KeyboardEvent) => event.stopPropagation()

/**
 * Uma linha da tabela do histórico. Clicar (ou Enter) leva ao funil; o chevron e as ações não
 * navegam.
 */
export function ClientHistoryRow({ doc, actions, version = false, expandable }: ClientHistoryRowProps) {
    const sent = Boolean(doc.enviadaEm)
    const open = actions.onOpenFunnel
    return (
        <div
            role="row"
            tabIndex={open ? 0 : undefined}
            onClick={open ?? undefined}
            onKeyDown={open ? (event) => event.key === "Enter" && event.target === event.currentTarget && open() : undefined}
            style={{ gridTemplateColumns: HISTORY_COLUMNS }}
            className={cn(HISTORY_GRID, "min-h-[60px] border-b py-2 text-xs transition-colors", open && "cursor-pointer hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none", version && "bg-muted/20 text-muted-foreground")}
            data-testid={version ? "history-version-row" : "history-row"}
        >
            <span role="cell" className={cn("flex min-w-0 items-center gap-1.5", version && "pl-7")}>
                {expandable && (
                    <button
                        type="button"
                        onClick={(event) => {
                            stop(event)
                            expandable.onToggle()
                        }}
                        onKeyDown={stop}
                        aria-expanded={expandable.expanded}
                        aria-label={`${expandable.expanded ? "Recolher" : "Expandir"} versões anteriores de ${documentName(doc)}`}
                        className="-ml-1 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                        <ChevronRight className={cn("h-4 w-4 transition-transform duration-200", expandable.expanded && "rotate-90")} aria-hidden />
                    </button>
                )}
                <span className="min-w-0">
                    <span className={cn("block truncate text-sm font-medium", version && "font-normal")}>{documentName(doc)}</span>
                    {doc.tipo === "cotacao" && doc.montadaPeloAgente && <span className="block truncate text-muted-foreground">Montada pelo agente</span>}
                    {expandable && !expandable.expanded && <span className="block truncate text-muted-foreground">{expandable.count === 1 ? "1 versão anterior" : `${expandable.count} versões anteriores`}</span>}
                </span>
            </span>
            <span role="cell" className="min-w-0 truncate">
                {doc.filialNome ?? "—"}
            </span>
            <span role="cell" className="min-w-0">
                <span className="block truncate">{formatDay(sentOrCreatedAt(doc))}</span>
                {!sent && <span className="block truncate text-muted-foreground">{doc.tipo === "proposta" ? inGender("Criada", doc.categoria.artigo) : "Criada"} em</span>}
            </span>
            <span role="cell" className="min-w-0 truncate">
                {formatDay(doc.vencimento)}
            </span>
            <span role="cell" className="min-w-0 truncate">
                {doc.responsavelNome ?? <span className="text-muted-foreground">—</span>}
            </span>
            <span role="cell" className="min-w-0">
                <DocumentStatusCell doc={doc} />
            </span>
            <span role="cell" className="flex justify-end gap-0.5" onClick={stop} onKeyDown={stop}>
                <IconAction icon={Eye} label="Visualizar PDF" onClick={() => actions.onView(doc)} className="h-8 w-8" />
                {actions.onDownload && <IconAction icon={Download} label="Baixar PDF" onClick={() => actions.onDownload?.(doc)} className="h-8 w-8" />}
            </span>
        </div>
    )
}
