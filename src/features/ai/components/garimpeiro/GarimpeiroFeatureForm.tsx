"use client"

import Link from "next/link"
import { zodResolver } from "@hookform/resolvers/zod"
import { Search } from "lucide-react"
import { useWatch } from "react-hook-form"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Select } from "@/components/zaturno/select"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { integrationPath, type IntegrationId } from "@/lib/integrations/catalog"
import { SEARCH_ENGINES, type SearchEngineId } from "@/lib/web-search/registry"
import { useIntegrations } from "@/features/integrations/hooks/useIntegrations"
import { DEFAULT_GARIMPEIRO_FEATURE, garimpeiroFeatureSchema, type GarimpeiroFeatureSettings } from "../../schemas"
import type { AiFeatureDto } from "../../types"
import { useAiProviderStatuses, useSaveAiFeature } from "../../hooks/useAi"
import { ProviderModelCard } from "../ProviderModelCard"
import { useFeatureForm } from "../useFeatureForm"
import { DataItemsEditor } from "./DataItemsEditor"
import { GarimpeiroJevCard } from "./GarimpeiroJevCard"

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
    const motor = useWatch({ control: form.control, name: "motorBusca" })
    const configured = (id: string) => integrations.data?.find((item) => item.id === id)?.configured === true
    const engines = SEARCH_ENGINES.filter((engine) => configured(engine.integrationId) || engine.id === motor)
    const motorReady = configured(SEARCH_ENGINES.find((engine) => engine.id === motor)?.integrationId ?? "")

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
            <Card icon={<Search />} title="Motor de busca" description="Onde o agente procura as empresas na web.">
                <div className="space-y-2">
                    <Select
                        label="Motor de busca"
                        value={motor}
                        disabled={readOnly}
                        isLoading={integrations.isLoading}
                        options={engines.map((engine) => ({ value: engine.id, label: engine.label }))}
                        onValueChange={(value) => form.setValue("motorBusca", value as SearchEngineId, { shouldDirty: true, shouldValidate: true })}
                        error={errorOf("motorBusca")}
                    />
                    {!integrations.isLoading && !motorReady && (
                        <p className="text-xs text-warning">
                            O motor escolhido não está configurado em Integrações.{" "}
                            <Link href={integrationPath((SEARCH_ENGINES.find((engine) => engine.id === motor)?.integrationId ?? "exa") as IntegrationId)} className="font-medium underline-offset-4 hover:underline">
                                Configurar o Exa.ai
                            </Link>
                        </p>
                    )}
                </div>
            </Card>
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
