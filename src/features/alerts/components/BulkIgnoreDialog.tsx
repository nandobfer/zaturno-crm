"use client"

import { Alert } from "@/components/zaturno/alert"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Modal } from "@/components/zaturno/modal"
import { ALERT_BAND_APPEARANCE, ALERT_BAND_LABELS, ALERT_TYPE_DEFS, type ActiveAlertType } from "../constants"
import type { IgnoreAlertData } from "../schemas"
import { AlertIcon } from "./AlertIcon"
import { IgnoreReasonForm } from "./IgnoreReasonForm"

/** O que o lote alcança: os filtrados (Tipo + contagem de Abertos) ou os selecionados na lista. */
export interface BulkIgnoreTarget {
    /** Nos selecionados, só quando todos são do mesmo tipo. */
    tipo?: ActiveAlertType
    quantidade: number
    /** "Toda a equipe", "Seus alertas", o nome do responsável, "Sem responsável" ou "Selecionados na lista". */
    quem: string
}

interface BulkIgnoreDialogProps {
    target: BulkIgnoreTarget | null
    pending: boolean
    error: string | null
    onOpenChange: (open: boolean) => void
    onConfirm: (data: IgnoreAlertData) => void
}

export const alertCount = (count: number) => (count === 1 ? "1 alerta" : `${count.toLocaleString("pt-BR")} alertas`)

/** "Ignorar alertas em lote" (#287): resumo do que será ignorado, motivo e confirmação com a quantidade. */
export function BulkIgnoreDialog({ target, pending, error, onOpenChange, onConfirm }: BulkIgnoreDialogProps) {
    const def = target?.tipo ? ALERT_TYPE_DEFS[target.tipo] : null
    return (
        <Modal
            open={target !== null}
            onOpenChange={(open) => !pending && onOpenChange(open)}
            size="sm"
            icon="eye-off"
            title="Ignorar alertas em lote"
            description="Os alertas vão para Ignorados e só voltam se o problema acontecer de novo."
        >
            {target && (
                <div className="flex flex-col gap-200 pb-050">
                    <div className="flex items-start gap-150 rounded-200 bg-surface-sunken px-200 py-150" data-testid="bulk-ignore-summary">
                        {target.tipo && def && <AlertIcon tipo={target.tipo} faixa={def.faixa} />}
                        <div className="flex min-w-0 flex-col gap-050">
                            <div className="flex flex-wrap items-center gap-100">
                                <span className="text-body font-semibold text-default">{def?.label ?? "Tipos variados"}</span>
                                {def && <Lozenge appearance={ALERT_BAND_APPEARANCE[def.faixa]}>{ALERT_BAND_LABELS[def.faixa].titulo}</Lozenge>}
                            </div>
                            <p className="text-body text-subtle">
                                Você vai ignorar <strong className="font-semibold text-default">{alertCount(target.quantidade)}</strong> · {target.quem}
                            </p>
                        </div>
                    </div>
                    {error && (
                        <Alert appearance="danger" isAnnounced>
                            {error}
                        </Alert>
                    )}
                    <IgnoreReasonForm confirmLabel={`Ignorar ${alertCount(target.quantidade)}`} pending={pending} onCancel={() => onOpenChange(false)} onConfirm={onConfirm} />
                </div>
            )}
        </Modal>
    )
}
