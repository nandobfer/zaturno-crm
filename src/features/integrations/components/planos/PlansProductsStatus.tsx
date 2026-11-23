"use client"

import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePlanProducts, useSyncProducts } from "@/features/billing/hooks/usePaymentsAdmin"
import type { PlanProductStatusDto } from "@/features/billing/types"
import { formatCents } from "@/features/billing/utils/format"

const SLOT_LABEL = { mensal: "Mensal", anual: "Anual", vaga: "Vaga adicional" } as const
const STATE = {
    sincronizado: { label: "Sincronizado", appearance: "success" },
    pendente: { label: "Pendente", appearance: "warning" },
    falha: { label: "Falha", appearance: "danger" },
} as const

function SlotRow({ slot }: { slot: PlanProductStatusDto["slots"][number] }) {
    if (!slot.ref) {
        return (
            <li className="flex items-center justify-between gap-150 text-body-small">
                <span className="text-default">{SLOT_LABEL[slot.slot]}</span>
                <span className="text-subtle">{slot.precoPlanoCentavos > 0 ? "Ainda sem produto (salve os planos)" : "Sem preço, sem produto"}</span>
            </li>
        )
    }
    const state = STATE[slot.ref.estado]
    const mismatch = slot.precoGatewayCentavos !== null && slot.precoGatewayCentavos !== slot.precoPlanoCentavos
    return (
        <li className="flex flex-wrap items-center gap-150 text-body-small">
            <span className="min-w-24 text-default">{SLOT_LABEL[slot.slot]}</span>
            <span className="text-subtle">
                v{slot.ref.versao} · plano {formatCents(slot.precoPlanoCentavos)}
                {slot.precoGatewayCentavos !== null ? ` · gateway ${formatCents(slot.precoGatewayCentavos)}` : ""}
            </span>
            {slot.ref.productId && <span className="font-mono text-subtle">{slot.ref.productId}</span>}
            <Lozenge appearance={mismatch ? "danger" : state.appearance}>{mismatch ? "Preço diferente" : state.label}</Lozenge>
            {slot.ref.motivo && <span className="w-full text-danger">{slot.ref.motivo}</span>}
        </li>
    )
}

/**
 * Produtos dos planos no gateway (ZC-23): versão, estado e o preço no gateway × o preço no plano, por plano e ciclo, com
 * "Sincronizar produtos". Salvar os planos nunca chama o gateway: a versão nova fica pendente até a sincronização (ou o
 * primeiro checkout).
 */
export function PlansProductsStatus({ canEdit }: { canEdit: boolean }) {
    const query = usePlanProducts()
    const sync = useSyncProducts()
    if (query.isLoading) return <Skeleton shape="rect" height="6rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar os produtos" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
    const data = query.data
    return (
        <div className="flex flex-col gap-200" data-testid="plans-products">
            <div className="flex flex-wrap items-center justify-between gap-100">
                <h3 className="text-heading-small text-default">Produtos no gateway{data.modo ? ` (${data.modo === "producao" ? "Produção" : "Modo Teste"})` : ""}</h3>
                {canEdit && data.disponivel && (
                    <Button isLoading={sync.isPending} onClick={() => sync.mutate()}>
                        Sincronizar produtos
                    </Button>
                )}
            </div>
            {!data.disponivel && <Alert appearance="information">Configure a integração Pagamentos (gateway e chave do modo) para criar os produtos dos planos.</Alert>}
            {data.leituraGatewayFalhou && <Alert appearance="warning">Não foi possível ler os preços no gateway agora.</Alert>}
            <ul className="flex flex-col gap-200" aria-label="Produtos dos planos">
                {data.planos.map((plan) => (
                    <li key={plan.planoId} className="flex flex-col gap-075 rounded-md border border-default p-150">
                        <span className="text-body font-semibold text-default">{plan.planoNome}</span>
                        <ul className="flex flex-col gap-050">
                            {plan.slots.map((slot) => (
                                <SlotRow key={slot.slot} slot={slot} />
                            ))}
                        </ul>
                    </li>
                ))}
            </ul>
        </div>
    )
}
