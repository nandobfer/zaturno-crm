"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { Alert } from "@/components/zaturno/alert"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Select } from "@/components/zaturno/select"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { OptionTabs } from "@/components/crm/option-tabs"
import { useCompanyPlanAdmin, useFollowSubscription, useSetCompanyPlan } from "../hooks/useCompanyPlan"
import type { CompanyPlanAdminDto } from "../types"
import type { PlanBilling } from "../utils/cycle"
import { formatFullDate } from "../utils/format"
import { formatBrl } from "@/features/whatsapp/costs/constants"

const DEFAULT_OPTION = "__padrao__"
const BILLING_OPTIONS = [
    { value: "mensal" as const, label: "Mensal" },
    { value: "anual" as const, label: "Anual" },
]

/**
 * Plano da empresa na administração da plataforma (ZC-12): "Plano padrão" ou um plano específico com a cobrança
 * (Mensal/Anual). Trocar reinicia o ciclo e zera o consumo, por isso pede confirmação. Auditado no servidor.
 */
export function CompanyPlanCard({ companyId, canEdit }: { companyId: string; canEdit: boolean }) {
    const query = useCompanyPlanAdmin(companyId)
    return (
        <Card title="Plano" headingLevel={2} description="Plano que limita o uso desta empresa. Sem escolha, ela segue o plano padrão." data-testid="company-plan-card">
            {query.isLoading ? (
                <Skeleton shape="rect" height="5rem" />
            ) : query.isError || !query.data ? (
                <ErrorState title="Não foi possível carregar o plano" onRetry={() => void query.refetch()} />
            ) : (
                <CompanyPlanForm key={`${query.data.escolhidoId}-${query.data.cobranca}-${query.data.desde}`} companyId={companyId} data={query.data} canEdit={canEdit} />
            )}
        </Card>
    )
}

/** Sobreposição da administração (ZC-23, D17): o aviso e "Seguir assinatura". */
function SubscriptionOverride({ companyId, data, canEdit }: { companyId: string; data: CompanyPlanAdminDto; canEdit: boolean }) {
    const follow = useFollowSubscription(companyId)
    const [confirming, setConfirming] = useState(false)
    return (
        <Alert
            appearance="information"
            actions={
                canEdit ? (
                    <Button appearance="link" onClick={() => setConfirming(true)}>
                        Seguir assinatura
                    </Button>
                ) : undefined
            }
        >
            {data.assinatura ? `Plano definido pela administração; cobrança: ${data.assinatura.planoNome}` : "Plano definido pela administração."}
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                appearance="primary"
                title="Seguir a assinatura?"
                description={
                    data.assinatura
                        ? `A empresa passa para o plano assinado (${data.assinatura.planoNome}). O ciclo recomeça no período pago da assinatura.`
                        : "Sem assinatura, a empresa passa a seguir o plano padrão. O ciclo recomeça agora."
                }
                confirmLabel="Seguir assinatura"
                onConfirm={async () => {
                    await follow.mutateAsync()
                }}
            />
        </Alert>
    )
}

function CompanyPlanForm({ companyId, data, canEdit }: { companyId: string; data: CompanyPlanAdminDto; canEdit: boolean }) {
    const save = useSetCompanyPlan(companyId)
    const [planoId, setPlanoId] = useState<string | null>(data.escolhidoId)
    const [cobranca, setCobranca] = useState<PlanBilling>(data.cobranca)
    const [confirming, setConfirming] = useState(false)
    const dirty = planoId !== data.escolhidoId || (planoId !== null && cobranca !== data.cobranca)
    const options = [{ value: DEFAULT_OPTION, label: "Plano padrão" }, ...data.opcoes.map((plan) => ({ value: plan.id, label: plan.ativo ? plan.nome : `${plan.nome} (descontinuado)`, disabled: !plan.ativo }))]

    return (
        <div className="flex flex-col gap-200">
            <p className="text-body-small text-subtle">
                Em vigor: <strong className="font-semibold text-default">{data.vigente?.nome ?? "nenhum"}</strong> desde {formatFullDate(data.desde)}
                {data.descontinuadoAte ? ` · descontinuado, vale até ${formatFullDate(data.descontinuadoAte)}` : ""}
            </p>
            {data.assinatura && (
                <p className="text-body-small text-subtle" data-testid="company-plan-subscription">
                    Cobrança: {data.assinatura.planoNome} ({data.assinatura.ciclo === "anual" ? "anual" : "mensal"})
                </p>
            )}
            {data.gastoWhatsApp.usado !== null && (
                <p className="text-body-small text-subtle" data-testid="company-plan-whatsapp-spend">
                    Gasto com WhatsApp no ciclo: {formatBrl(data.gastoWhatsApp.usado)}
                    {data.gastoWhatsApp.limite !== null ? ` de ${formatBrl(data.gastoWhatsApp.limite)}` : " (ilimitado)"}
                </p>
            )}
            {data.sobreposto && <SubscriptionOverride companyId={companyId} data={data} canEdit={canEdit} />}
            <div className={FORM_GRID}>
                <Select
                    id="company-plan"
                    label="Plano"
                    options={options}
                    value={planoId ?? DEFAULT_OPTION}
                    disabled={!canEdit}
                    onValueChange={(value) => {
                        const next = value === DEFAULT_OPTION ? null : value
                        setPlanoId(next)
                        if (next === null) setCobranca("mensal")
                    }}
                />
                {planoId !== null && (
                    <Field id="company-plan-billing" label="Cobrança">
                        <OptionTabs id="company-plan-billing" aria-label="Cobrança" value={cobranca} onChange={setCobranca} options={BILLING_OPTIONS} disabled={!canEdit} />
                    </Field>
                )}
            </div>
            {canEdit && (
                <div className="flex justify-end gap-100">
                    <Button
                        type="button"
                        disabled={!dirty || save.isPending}
                        onClick={() => {
                            setPlanoId(data.escolhidoId)
                            setCobranca(data.cobranca)
                        }}
                    >
                        Desfazer
                    </Button>
                    <Button type="button" appearance="primary" disabled={!dirty} isLoading={save.isPending} onClick={() => setConfirming(true)}>
                        Salvar plano
                    </Button>
                </div>
            )}
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                appearance="primary"
                title="Alterar o plano da empresa?"
                description={
                    data.assinatura
                        ? "O ciclo da empresa recomeça agora e o consumo do mês e do dia volta a zero. A cobrança da assinatura não muda: o plano escolhido aqui vale sobre ela até \"Seguir assinatura\"."
                        : "O ciclo da empresa recomeça agora e o consumo do mês e do dia volta a zero."
                }
                confirmLabel="Alterar plano"
                onConfirm={async () => {
                    await save.mutateAsync({ planoId, cobranca: planoId === null ? "mensal" : cobranca })
                    setConfirming(false)
                }}
            />
        </div>
    )
}
