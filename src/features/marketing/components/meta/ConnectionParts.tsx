"use client"

import type { ReactNode } from "react"
import { Alert } from "@/components/zaturno/alert"
import { Lozenge } from "@/components/zaturno/lozenge"
import { CHECK_RESULT_LABELS, type CheckResult } from "../../conversions/destinations/meta/constants"
import { formatWhen } from "../conversions/ConversionStatus"

/** Partes do cartão de um vínculo com a Meta, iguais na Meta Ads (ZC-99) e na Meta Ads — WhatsApp (ZC-100). */

const CHECK = { ok: "success", divergente: "danger", nao_comprovado: "warning" } as const satisfies Record<CheckResult, string>

export function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium wrap-anywhere">{children}</dd>
        </div>
    )
}

export function ConnectionChecks({ em, items }: { em: string; items: ReadonlyArray<{ label: string; resultado: CheckResult }> }) {
    return (
        <section className="space-y-2" aria-label="Verificação na Meta">
            <p className="text-xs text-muted-foreground">Verificado em {formatWhen(em)}</p>
            <ul className="space-y-1">
                {items.map((item) => (
                    <li key={item.label} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span>{item.label}</span>
                        <Lozenge appearance={CHECK[item.resultado]}>{CHECK_RESULT_LABELS[item.resultado]}</Lozenge>
                    </li>
                ))}
            </ul>
        </section>
    )
}

export function ConnectionPending({ items, transmitting }: { items: readonly string[]; transmitting: boolean }) {
    if (items.length === 0) return null
    return (
        <Alert appearance="warning" title={transmitting ? "Os envios estão parados" : "Falta para ativar"}>
            <ul className="list-disc pl-4">
                {items.map((item) => (
                    <li key={item}>{item}</li>
                ))}
            </ul>
        </Alert>
    )
}
