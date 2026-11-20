import { Lozenge, type StatusAppearance } from "@/components/zaturno/lozenge"
import { OFFER_SITUATION_LABEL, type OfferSituation } from "../../constants"

const APPEARANCE: Record<OfferSituation, { appearance: StatusAppearance; isBold?: boolean }> = {
    vigente: { appearance: "success" },
    agendada: { appearance: "information" },
    inativa: { appearance: "neutral" },
    encerrada: { appearance: "neutral", isBold: true },
}

/** Selo da situação da oferta (vigente, agendada, inativa, encerrada). */
export function OfferSituationPill({ situacao, className }: { situacao: OfferSituation; className?: string }) {
    return (
        <Lozenge {...APPEARANCE[situacao]} className={className}>
            {OFFER_SITUATION_LABEL[situacao]}
        </Lozenge>
    )
}
