"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import { ALERT_SELECTION_MAX, ALERT_TYPE_DEFS } from "../constants"
import { alertCount, type BulkIgnoreTarget } from "./BulkIgnoreDialog"

export type BulkIgnoreMode = "selecao" | "filtro"

interface AlertListBulkBarProps {
    /** Aba Abertos, com a permissão e com alertas na lista; senão a faixa some. */
    visible: boolean
    /** Os filtrados (Tipo escolhido), ou `null`. */
    target: BulkIgnoreTarget | null
    selectedCount: number
    allState: boolean | "indeterminate"
    onToggleAll: () => void
    onClear: () => void
    onIgnore: (mode: BulkIgnoreMode) => void
}

interface AlertListSelectionFooterProps {
    selectedCount: number
    onIgnore: () => void
}

const selectedLabel = (count: number) => (count === 1 ? "1 selecionado" : `${count.toLocaleString("pt-BR")} selecionados`)

/**
 * Faixa no topo da lista (#287): "selecionar todos os carregados" e, conforme o caso, os marcados
 * ("N selecionados" e "Limpar"; o "Ignorar" fica no rodapé) ou os filtrados pelo Tipo ("Ignorar os N").
 */
export function AlertListBulkBar({ visible, target, selectedCount, allState, onToggleAll, onClear, onIgnore }: AlertListBulkBarProps) {
    const overLimit = selectedCount > ALERT_SELECTION_MAX
    return (
        <AnimatePresence initial={false}>
            {visible && (
                <motion.div
                    key="bulk"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
                    className="shrink-0 overflow-hidden"
                    data-testid="alert-bulk-bar"
                >
                    <div className="flex min-h-[3rem] items-center gap-150 border-b border-default bg-surface-sunken px-200 py-100">
                        <Checkbox label="Selecionar todos os carregados" isLabelHidden checked={allState} onCheckedChange={onToggleAll} className="shrink-0" />
                        <p className="min-w-0 flex-1 truncate text-body-small text-subtle">
                            {selectedCount > 0 ? (
                                <>
                                    <span className="font-semibold text-default">{selectedLabel(selectedCount)}</span>
                                    {overLimit && <span className="text-danger"> · até {ALERT_SELECTION_MAX} por vez</span>}
                                </>
                            ) : target?.tipo ? (
                                <>
                                    <span className="font-semibold text-default">{alertCount(target.quantidade)}</span> de {ALERT_TYPE_DEFS[target.tipo].label} · {target.quem}
                                </>
                            ) : (
                                "Selecione para ignorar em lote"
                            )}
                        </p>
                        {selectedCount > 0 ? (
                            <Button size="sm" appearance="subtle" onClick={onClear} className="shrink-0">
                                Limpar
                            </Button>
                        ) : (
                            target && (
                                <Button size="sm" iconBefore="eye-off" onClick={() => onIgnore("filtro")} className="shrink-0">
                                    {target.quantidade === 1 ? "Ignorar este" : `Ignorar os ${target.quantidade.toLocaleString("pt-BR")}`}
                                </Button>
                            )
                        )}
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}

/** Rodapé da lista com alertas marcados (#287): "Ignorar N selecionados", desligado acima do limite. */
export function AlertListSelectionFooter({ selectedCount, onIgnore }: AlertListSelectionFooterProps) {
    return (
        <AnimatePresence initial={false}>
            {selectedCount > 0 && (
                <motion.div
                    key="selection"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
                    className="shrink-0 overflow-hidden"
                    data-testid="alert-selection-footer"
                >
                    <div className="border-t border-default bg-surface-raised px-200 py-150">
                        <Button fullWidth iconBefore="eye-off" onClick={onIgnore} disabled={selectedCount > ALERT_SELECTION_MAX}>
                            Ignorar {selectedLabel(selectedCount)}
                        </Button>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
