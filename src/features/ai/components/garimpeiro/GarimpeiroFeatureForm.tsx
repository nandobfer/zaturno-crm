"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useWatch } from "react-hook-form"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import type { SearchEngineId } from "@/lib/web-search/registry"
import { useIntegrations } from "@nandobfer/integracoes/react"
import { DEFAULT_GARIMPEIRO_FEATURE, garimpeiroFeatureSchema, type GarimpeiroFeatureSettings } from "../../schemas"
import type { AiFeatureDto } from "../../types"
import { useAiProviderStatuses, useSaveAiFeature } from "../../hooks/useAi"
import { ProviderModelCard } from "../ProviderModelCard"
import { useFeatureForm } from "../useFeatureForm"
import { DataItemsEditor } from "./DataItemsEditor"
import { GarimpeiroJevCard } from "./GarimpeiroJevCard"
import { SearchEngineCard, type SearchEngineValue } from "./SearchEngineCard"

/**
 * Configuração global do Agente Garimpeiro (ZC-50): modelo (com reservas), tempo-limite, instruções, dados obrigatórios
 * e opcionais, motor de busca e a pontuação com o JEV. O interruptor global grava sozinho (`GarimpeiroGlobalCard`);
 * aqui o "Salvar" mantém o interruptor como está no servidor.
 */
export function GarimpeiroFeatureForm({ data, onDirtyChange, readOnly }: { data: AiFeatureDto<GarimpeiroFeatureSettings>; onDirtyChange: (dirty: boolean) => void; readOnly: boolean }) {
    const save = useSaveAiFeature("garimpeiro")
    const { providers } = useAiProviderStatuses()
    const integrations = useIntegrations()
    const { form, dirty, modelValue, setModel, modelErrors, errorOf } = useFeatureForm<GarimpeiroFeatureSettings>(zodResolver(garimpeiroFeatureSchema), DEFAULT_GARIMPEIRO_FEATURE, data.settings, onDirtyChange)
    const [motorBusca, motoresReserva] = useWatch({ control: form.control, name: ["motorBusca", "motoresReserva"] })
    const configured = (id: string) => integrations.data?.find((item) => item.id === id)?.configured === true
    const reservaErrors = form.formState.errors.motoresReserva as unknown as Array<{ message?: string } | undefined> | undefined
    const setEngines = (patch: Partial<SearchEngineValue>) => {
        if (patch.motorBusca) form.setValue("motorBusca", patch.motorBusca, { shouldDirty: true, shouldValidate: true })
        // Item recém-adicionado fica `null` até a escolha: o schema recusa e mostra o erro no item.
        if (patch.motoresReserva) form.setValue("motoresReserva", patch.motoresReserva as SearchEngineId[], { shouldDirty: true, shouldValidate: true })
    }

    const submit = () =>
        void form.handleSubmit(async (values) => {
            const saved = await save.mutateAsync({ ...values, enabled: data.settings.enabled }).catch(() => null)
            if (saved) form.reset(saved.settings)
        })()

    return (
        <div className="space-y-4">
            <ProviderModelCard value={modelValue} onChange={setModel} providers={providers} errors={modelErrors} requireTools readOnly={readOnly} />
            <Card title="Instruções" description="Instruções-base do agente em todas as empresas. O roteiro, os critérios, a mínima, os dados e os motivos de desqualificação de cada empresa são acrescentados pelo CRM.">
                <div className={FORM_GRID}>
                    <TextArea id="garimpeiro-instructions" label="Instruções do agente" rows={8} error={errorOf("instructions")} disabled={readOnly} className="sm:col-span-2" {...form.register("instructions")} />
                    <TextField
                        id="garimpeiro-timeout"
                        label="Tempo-limite de cada execução (minutos)"
                        type="number"
                        error={errorOf("timeoutMinutes")}
                        helperText="Passando disso, a execução é encerrada. Há também um teto técnico de 15 minutos."
                        disabled={readOnly}
                        className="sm:col-span-2"
                        {...form.register("timeoutMinutes", { valueAsNumber: true })}
                    />
                </div>
            </Card>
            <DataItemsEditor form={form} name="dadosObrigatorios" title="Dados obrigatórios" description="Sem algum destes, a empresa não é cadastrada. Os do cadastro do cliente são conferidos pelo CRM." readOnly={readOnly} />
            <DataItemsEditor form={form} name="dadosOpcionais" title="Dados opcionais" description="Coletados quando o agente encontra." readOnly={readOnly} />
            <SearchEngineCard
                value={{ motorBusca, motoresReserva: motoresReserva ?? [] }}
                onChange={setEngines}
                isConfigured={configured}
                loading={integrations.isLoading}
                errors={{ motorBusca: errorOf("motorBusca"), motoresReserva: Array.from(reservaErrors ?? [], (item) => item?.message) }}
                readOnly={readOnly}
            />
            <GarimpeiroJevCard form={form} providers={providers} readOnly={readOnly} />
            {!readOnly && (
                <div className="flex flex-wrap justify-end gap-2 border-t pt-6">
                    <Button type="button" disabled={!dirty || save.isPending} onClick={() => form.reset(data.settings)}>
                        Desfazer
                    </Button>
                    <Button type="button" appearance="primary" iconBefore="save" disabled={!dirty && !data.isDefault} isLoading={save.isPending} onClick={submit}>
                        Salvar
                    </Button>
                </div>
            )}
        </div>
    )
}
