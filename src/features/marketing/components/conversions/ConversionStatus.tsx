"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Lozenge } from "@/components/zaturno/lozenge"
import { DELIVERY_STATUS_LABELS, type DeliveryStatus } from "../../conversions/constants"

const APPEARANCE = { pendente: "information", aguardando: "information", simulado: "success", validado: "success", enviado: "information", aceito: "success", processando: "information", processado: "success", processado_avisos: "warning", atribuido: "success", bloqueado: "warning", expirado: "danger", incerto: "warning", falha: "danger", cancelado: "neutral", substituido: "neutral" } as const satisfies Record<DeliveryStatus, string>

export const ConversionStatus = ({ status }: { status: DeliveryStatus }) => <Lozenge appearance={APPEARANCE[status]}>{DELIVERY_STATUS_LABELS[status]}</Lozenge>

export const formatWhen = (iso: string) => format(new Date(iso), "dd/MM/yyyy HH:mm", { locale: ptBR })

/** `null` quando não há valor ou a pessoa não vê cotações. */
export const formatMoney = ({ valor, moeda }: { valor?: number | null; moeda?: string | null }) => (typeof valor === "number" ? valor.toLocaleString("pt-BR", { style: "currency", currency: moeda ?? "BRL" }) : null)

export function Impediments({ items }: { items: ReadonlyArray<{ codigo: string; texto: string }> }) {
    if (items.length === 0) return null
    return (
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground" aria-label="Impedimentos">
            {items.map((item) => (
                <li key={item.codigo}>{item.texto}</li>
            ))}
        </ul>
    )
}
