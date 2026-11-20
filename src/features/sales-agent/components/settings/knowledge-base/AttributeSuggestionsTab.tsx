"use client"

import { useMemo, useRef, useState } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { Check, Tags, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { EmptyState } from "@/components/feedback/EmptyState"
import { KNOWLEDGE_MESSAGES } from "../../../knowledge/constants"
import type { KnowledgeSuggestionDto } from "../../../knowledge/types"

const ROW_HEIGHT = 64
/** Acima disto a lista é virtualizada (padrão do projeto: listas com mais de 50 itens). */
const VIRTUALIZE_FROM = 50

function rowTitle(row: KnowledgeSuggestionDto): string {
    if (row.tipo === "atributo") return `Atributo novo: ${row.atributo?.rotulo ?? ""}`
    return `${row.produto?.nome ?? "Produto"}${row.produto?.sku ? ` (${row.produto.sku})` : ""}`
}

function rowDetail(row: KnowledgeSuggestionDto): string {
    if (row.tipo === "atributo") {
        const opcoes = Array.isArray(row.dados.opcoes) ? (row.dados.opcoes as string[]) : []
        return row.dados.tipo === "lista" && opcoes.length ? `Lista: ${opcoes.join(", ")}` : "Texto"
    }
    return `${row.atributo?.rotulo ?? ""}: ${row.valor ?? ""}`
}

/**
 * Aba "Atributos" da revisão: atributos novos no topo (precisam ser aceitos antes dos valores que
 * dependem deles), depois produto, atributo, valor e o trecho. Aceitar/recusar por linha e em lote.
 * Sem `settings.products.manage`, tudo aparece com os botões desabilitados e o aviso.
 */
export function AttributeSuggestionsTab({ rows, canAccept, pending, onDecide }: { rows: KnowledgeSuggestionDto[]; canAccept: boolean; pending: boolean; onDecide: (ids: string[], decisao: "aceitar" | "recusar") => void }) {
    const [selected, setSelected] = useState<Set<string>>(new Set())
    const scrollRef = useRef<HTMLDivElement>(null)
    const virtual = rows.length > VIRTUALIZE_FROM
    const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_HEIGHT, overscan: 8, enabled: virtual })
    const chosen = useMemo(() => rows.filter((row) => selected.has(row.id)).map((row) => row.id), [rows, selected])
    const acceptable = useMemo(() => new Set(rows.filter((row) => !row.aguardaAtributo).map((row) => row.id)), [rows])
    const toggle = (id: string, on: boolean) => setSelected((current) => {
        const next = new Set(current)
        if (on) next.add(id)
        else next.delete(id)
        return next
    })
    const decide = (ids: string[], decisao: "aceitar" | "recusar") => {
        onDecide(decisao === "aceitar" ? ids.filter((id) => acceptable.has(id)) : ids, decisao)
        setSelected(new Set())
    }

    if (rows.length === 0) return <EmptyState icon={Tags} title="Nenhum atributo sugerido" description="O documento não trouxe atributo para os produtos do catálogo." className="py-6" />

    const renderRow = (row: KnowledgeSuggestionDto) => (
        <div className="flex h-full items-start gap-3 border-b px-1 py-2">
            <Checkbox checked={selected.has(row.id)} disabled={!canAccept || pending} onCheckedChange={(on) => toggle(row.id, on)} aria-label={`Selecionar ${rowTitle(row)}`} className="mt-1" />
            <div className="min-w-0 flex-1">
                <p className={row.tipo === "atributo" ? "truncate text-sm font-semibold" : "truncate text-sm font-medium"}>{rowTitle(row)}</p>
                <p className="truncate text-xs">{rowDetail(row)}</p>
                {row.trecho && <p className="truncate text-xs italic text-muted-foreground">“{row.trecho}”</p>}
            </div>
            <div className="flex shrink-0 gap-1">
                <Button type="button" size="sm" variant="outline" className="h-7 gap-1" disabled={!canAccept || pending || row.aguardaAtributo} title={row.aguardaAtributo ? "Aceite antes o atributo novo deste valor" : undefined} onClick={() => decide([row.id], "aceitar")}>
                    <Check className="h-3.5 w-3.5" aria-hidden /> Aceitar
                </Button>
                <Button type="button" size="sm" variant="ghost" className="h-7 gap-1" disabled={!canAccept || pending} onClick={() => decide([row.id], "recusar")}>
                    <X className="h-3.5 w-3.5" aria-hidden /> Recusar
                </Button>
            </div>
        </div>
    )

    return (
        <div className="space-y-2">
            {!canAccept && <p className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">{KNOWLEDGE_MESSAGES.productsRequired}</p>}
            <div className="flex flex-wrap items-center gap-2">
                <Checkbox
                    checked={chosen.length === rows.length}
                    disabled={!canAccept || pending}
                    onCheckedChange={(on) => setSelected(on ? new Set(rows.map((row) => row.id)) : new Set())}
                    aria-label="Selecionar todos"
                />
                <span className="text-xs text-muted-foreground">{chosen.length ? `${chosen.length} selecionada(s)` : `${rows.length} sugestão(ões)`}</span>
                <Button type="button" size="sm" className="ml-auto h-7" disabled={!canAccept || pending || chosen.length === 0} onClick={() => decide(chosen, "aceitar")}>
                    Aceitar selecionados
                </Button>
                <Button type="button" size="sm" variant="outline" className="h-7" disabled={!canAccept || pending || chosen.length === 0} onClick={() => decide(chosen, "recusar")}>
                    Recusar selecionados
                </Button>
            </div>
            <div ref={scrollRef} className="max-h-[50vh] overflow-y-auto">
                {virtual ? (
                    <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                        {virtualizer.getVirtualItems().map((item) => (
                            <div key={rows[item.index]!.id} style={{ position: "absolute", top: 0, left: 0, right: 0, height: item.size, transform: `translateY(${item.start}px)` }}>
                                {renderRow(rows[item.index]!)}
                            </div>
                        ))}
                    </div>
                ) : (
                    rows.map((row) => <div key={row.id}>{renderRow(row)}</div>)
                )}
            </div>
        </div>
    )
}
