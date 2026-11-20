"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { ErrorState } from "@/components/feedback/ErrorState"
import { FORM_GRID } from "@/components/crm/form-grid"
import { DEFAULT_SUMMARY_FEATURE, summaryFeatureSchema, type SummaryFeatureSettings } from "../../schemas"
import { useAiFeature, useAiProviderStatuses, useSaveAiFeature } from "../../hooks/useAi"
import { FeatureFormShell } from "../FeatureFormShell"
import { ProviderModelCard } from "../ProviderModelCard"
import { useFeatureForm } from "../useFeatureForm"

/**
 * Aba "Resumo": formata e resume as memórias (globais, da empresa e do contato) e dá acabamento à
 * nota de passagem do Agente Vendedor. Cópia de "Resumos de tarefas" do my-tasks.
 */
export function SummaryFeatureTab({ onDirtyChange, readOnly }: { onDirtyChange: (dirty: boolean) => void; readOnly: boolean }) {
    const query = useAiFeature("summary")
    const save = useSaveAiFeature("summary")
    const { providers } = useAiProviderStatuses()
    const { form, dirty, modelValue, setModel, modelErrors, errorOf } = useFeatureForm<SummaryFeatureSettings>(zodResolver(summaryFeatureSchema), DEFAULT_SUMMARY_FEATURE, query.data?.settings, onDirtyChange)

    if (query.isLoading) return <Skeleton shape="rect" height="24rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar a configuração" onRetry={() => void query.refetch()} />
    const data = query.data

    return (
        <FeatureFormShell
            id="ai-summary-enabled"
            label="Resumo"
            description="Revisa o texto das memórias antes de salvar e gera o resumo de uma linha mostrado nas listas. Desligado, a memória é salva como escrita"
            enabled={form.watch("enabled")}
            onEnabledChange={(value) => form.setValue("enabled", value, { shouldDirty: true, shouldValidate: true })}
            availability={data.availability}
            dirty={dirty}
            isDefault={data.isDefault}
            pending={save.isPending}
            readOnly={readOnly}
            onUndo={() => form.reset(data.settings)}
            onSave={() => void form.handleSubmit(async (values) => {
                const saved = await save.mutateAsync(values).catch(() => null)
                if (saved) form.reset(saved.settings)
            })()}
        >
            <ProviderModelCard value={modelValue} onChange={setModel} providers={providers} errors={modelErrors} readOnly={readOnly} />
            <Card title="Instruções" description="O formato da resposta (texto revisado + resumo) é acrescentado pelo CRM.">
                <div className={FORM_GRID}>
                    <TextArea
                        id="summary-instructions"
                        label="Instruções do Resumo"
                        error={errorOf("instructions")}
                        className="sm:col-span-2"
                        rows={6}
                        disabled={readOnly}
                        {...form.register("instructions")}
                    />
                    <TextField
                        id="summary-max"
                        label="Tamanho máximo do resumo (caracteres)"
                        error={errorOf("maxLength")}
                        className="sm:col-span-2"
                        type="number"
                        disabled={readOnly}
                        {...form.register("maxLength", { valueAsNumber: true })}
                    />
                </div>
            </Card>
        </FeatureFormShell>
    )
}
