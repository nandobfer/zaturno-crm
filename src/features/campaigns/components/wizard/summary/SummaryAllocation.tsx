"use client"

import { Skeleton } from "@/components/zaturno/skeleton"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { RESERVATION_HOURS_DEFAULT } from "../../../constants"
import type { CampaignInput } from "../../../schemas"
import { ReadOnlyChips, SummaryRow } from "./SummaryParts"

/** Responsáveis: por filial ou os vendedores escolhidos (chips), e o tempo de reserva da conversa (issue #245). */
export function SummaryAllocation({ alocacao }: { alocacao: CampaignInput["alocacao"] }) {
    const manual = alocacao.modo === "manual"
    const members = useCompanyMembers(manual)
    const ids = alocacao.vendedores ?? []
    const names = (members.data ?? []).filter((member) => ids.includes(member.id)).map((member) => member.nome)
    return (
        <dl>
            <SummaryRow label="Modo">{manual ? "Manual (rodízio entre os vendedores escolhidos)" : "Por filial (vendedor do cliente)"}</SummaryRow>
            {manual && (
                <SummaryRow label="Vendedores">
                    {members.isLoading ? <Skeleton shape="rect" className="h-6 w-48" /> : <ReadOnlyChips items={names} empty="Nenhum vendedor escolhido" aria-label="Vendedores escolhidos" />}
                </SummaryRow>
            )}
            <SummaryRow label="Tempo de reserva da conversa">{reservationLabel(alocacao.reservaHoras)}</SummaryRow>
        </dl>
    )
}

function reservationLabel(horas: number | undefined): string {
    const value = typeof horas === "number" && Number.isFinite(horas) ? horas : RESERVATION_HOURS_DEFAULT
    return value === 1 ? "1 hora" : `${value} horas`
}
