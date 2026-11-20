import { BellOff } from "lucide-react"
import type { OptOutMotivo } from "../../types"

const OPT_OUT_LABEL: Record<OptOutMotivo, string> = { descadastro: "pediu descadastro", consentimento: "questionou o consentimento", manual: "registrado manualmente" }

/** Aviso de opt-out: o motivo e que o cliente não recebe campanhas. */
export function OptOutNotice({ motivo }: { motivo: OptOutMotivo }) {
    return (
        <p className="flex items-center gap-2 rounded-lg border border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning p-2.5 text-xs text-warning">
            <BellOff className="h-4 w-4 shrink-0" aria-hidden />
            Opt-out: o cliente {OPT_OUT_LABEL[motivo]}. Ele não recebe campanhas.
        </p>
    )
}
