"use client"

import { Lozenge, type StatusAppearance } from "@/components/zaturno/lozenge"
import { formatDateTime } from "@/features/funnel/utils/lead-table-columns"
import { BUTTON_STATUS_HINTS, BUTTON_STATUS_LABELS, type ButtonStatus } from "../../sites/constants"
import type { WhatsAppButtonDto } from "../../sites/types"

const APPEARANCE: Record<ButtonStatus, StatusAppearance> = {
    pausado: "neutral",
    destino_indisponivel: "warning",
    leads_desligados: "warning",
    aguardando_instalacao: "neutral",
    nao_encontrado: "warning",
    pronto: "information",
    aguardando_conversa: "information",
    recebendo: "success",
}

export function ButtonStatusLozenge({ situacao }: { situacao: ButtonStatus }) {
    return <Lozenge appearance={APPEARANCE[situacao]}>{BUTTON_STATUS_LABELS[situacao]}</Lozenge>
}

/** Orientação da situação e os totais, só para quem alcança a empresa inteira. */
export function WhatsAppDiagnostics({ button }: { button: WhatsAppButtonDto }) {
    const { totais } = button
    return (
        <div className="space-y-1 text-xs text-subtle">
            <p className={APPEARANCE[button.situacao] === "warning" ? "text-warning" : undefined}>{(button.ativo && button.motivo) || BUTTON_STATUS_HINTS[button.situacao]}</p>
            {totais && (
                <p>
                    {`Referências emitidas: ${totais.emitidas} · conversas confirmadas: ${totais.vinculadas}`}
                    {totais.ultimoVinculoEm && ` · última: ${formatDateTime(totais.ultimoVinculoEm)}`}
                </p>
            )}
        </div>
    )
}
