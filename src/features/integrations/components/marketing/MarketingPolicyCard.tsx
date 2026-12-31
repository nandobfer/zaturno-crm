"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { Clock } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"
import { cardMotion } from "@nandobfer/integracoes/react"
import { FORM_GRID } from "@/components/crm/form-grid"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { POLICY_GUIDANCE, REDUCTION_MESSAGE, REDUCTION_TITLE, RETENTION_FIELDS, RETENTION_HINTS, RETENTION_LABELS, type RetentionTerms } from "@/features/marketing/constants"
import { useMarketingPolicy, usePreviewMarketingPolicy, useSaveMarketingPolicy } from "@/features/marketing/hooks/useMarketingPolicy"
import { retentionTermsSchema } from "@/features/marketing/schemas"
import type { MarketingPolicyDto, MarketingPolicyImpactDto } from "@/features/marketing/types"

/** Integração Marketing (ZC-93): os quatro prazos globais. Reduzir mostra o impacto e exige confirmação. */
export function MarketingPolicyCard({ readOnly }: { readOnly: boolean }) {
    const policy = useMarketingPolicy()
    return (
        <motion.div {...cardMotion} {...guideTarget("marketing.prazos")}>
            <Card icon={<Clock />} title="Prazos de autorização e retenção" description="Valem para todas as empresas. Cada empresa liga o Marketing e escolhe as finalidades nas próprias Configurações.">
                {policy.isLoading ? (
                    <div className="space-y-3" role="status" aria-label="Carregando prazos">
                        <Skeleton shape="rect" height="4rem" />
                        <Skeleton shape="rect" height="4rem" />
                    </div>
                ) : policy.isError || !policy.data ? (
                    <ErrorState title="Não foi possível carregar os prazos" description={apiErrorMessage(policy.error, "Tente novamente.")} onRetry={() => void policy.refetch()} />
                ) : (
                    <PolicyForm key={policy.data.versao} policy={policy.data} readOnly={readOnly} />
                )}
            </Card>
        </motion.div>
    )
}

function PolicyForm({ policy, readOnly }: { policy: MarketingPolicyDto; readOnly: boolean }) {
    const preview = usePreviewMarketingPolicy()
    const save = useSaveMarketingPolicy()
    const [impact, setImpact] = useState<{ dto: MarketingPolicyImpactDto; prazos: RetentionTerms } | null>(null)
    const form = useForm<RetentionTerms>({ resolver: zodResolver(retentionTermsSchema), mode: "onChange", defaultValues: policy.prazos })
    const values = useWatch({ control: form.control })
    const { errors, isDirty } = form.formState
    const pending = preview.isPending || save.isPending

    // Fica dentro do formulário da página da integração: salva pelo botão, sem um `form` aninhado.
    const submit = form.handleSubmit(async (prazos) => {
        try {
            const dto = await preview.mutateAsync({ versao: policy.versao, prazos })
            if (dto.exigeConfirmacao) return setImpact({ dto, prazos })
            await save.mutateAsync({ versao: policy.versao, prazos })
            toast.success("Prazos salvos")
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível salvar os prazos."))
        }
    })

    return (
        <div className="space-y-4">
            <Alert appearance="information">{POLICY_GUIDANCE}</Alert>
            {policy.pendente && <Alert appearance="warning">A última redução já vale. A limpeza dos dados vencidos ainda está em andamento.</Alert>}
            <div className={FORM_GRID}>
                {RETENTION_FIELDS.map((field) => (
                    <TextField
                        key={field}
                        id={`marketing-${field}`}
                        type="number"
                        min={1}
                        step={1}
                        label={`${RETENTION_LABELS[field]} (dias)`}
                        disabled={readOnly || pending}
                        helperText={values[field] !== policy.prazos[field] ? `Alterado: era ${policy.prazos[field]} dias. ${RETENTION_HINTS[field]}` : RETENTION_HINTS[field]}
                        error={errors[field]?.message}
                        {...form.register(field, {
                            valueAsNumber: true,
                            // A coerência entre evidências e jornada depende dos dois campos.
                            onChange: () => void form.trigger("retencaoEvidencias"),
                        })}
                    />
                ))}
            </div>
            {!readOnly && (
                <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" disabled={!isDirty || pending} onClick={() => form.reset()}>
                        Desfazer
                    </Button>
                    <Button type="button" appearance="primary" iconBefore="save" disabled={!isDirty} isLoading={pending && !impact} onClick={() => void submit()}>
                        Salvar prazos
                    </Button>
                </div>
            )}
            <ConfirmDialog
                open={impact !== null}
                onOpenChange={(open) => !open && setImpact(null)}
                title={REDUCTION_TITLE}
                description={impact && <ReductionImpact impact={impact.dto} />}
                confirmLabel="Confirmar redução"
                errorMessage="Não foi possível salvar. Feche, confira os prazos atuais e tente de novo."
                onConfirm={async () => {
                    if (!impact) return
                    await save.mutateAsync({ versao: impact.dto.versao, prazos: impact.prazos, confirmacao: impact.dto.confirmacao })
                    toast.success("Prazos reduzidos")
                }}
            />
        </div>
    )
}

const count = (value: number | null) => (value === null ? "não apurado" : value.toLocaleString("pt-BR"))

function ReductionImpact({ impact }: { impact: MarketingPolicyImpactDto }) {
    return (
        <span className="block space-y-3">
            <span className="block">{REDUCTION_MESSAGE}</span>
            {impact.itens.map((item) => (
                <span key={item.campo} className="block">
                    <strong className="font-medium text-default">
                        {RETENTION_LABELS[item.campo]}: de {item.de} para {item.para} dias
                    </strong>
                    <span className="block">{item.reducao ? `Registros afetados: ${count(item.afetados)} · passam a estar vencidos: ${count(item.vencidos)}` : "Ampliação: vale só para registros novos."}</span>
                </span>
            ))}
            {!impact.estimativaDisponivel && <span className="block text-warning">Não foi possível estimar todo o impacto agora. A redução vale mesmo assim para os registros existentes.</span>}
        </span>
    )
}
