"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextArea } from "@/components/zaturno/textarea"
import { ErrorState } from "@/components/feedback/ErrorState"
import type { GarimpeiroAiFeatureId } from "../../constants"
import {
    DEFAULT_GARIMPEIRO_AFFINITIES_FEATURE,
    DEFAULT_GARIMPEIRO_EXPLANATION_FEATURE,
    DEFAULT_GARIMPEIRO_WEIGHTS_FEATURE,
    garimpeiroAffinitiesFeatureSchema,
    garimpeiroTextFeatureSchema,
    type GarimpeiroAffinitiesFeatureSettings,
} from "../../schemas"
import { useAiFeature, useAiProviderStatuses, useSaveAiFeature } from "../../hooks/useAi"
import { FeatureFormShell } from "../FeatureFormShell"
import { ProviderModelCard } from "../ProviderModelCard"
import { useFeatureForm } from "../useFeatureForm"

const DEFAULTS = {
    "garimpeiro-explanation": DEFAULT_GARIMPEIRO_EXPLANATION_FEATURE,
    "garimpeiro-weights": DEFAULT_GARIMPEIRO_WEIGHTS_FEATURE,
    "garimpeiro-affinities": DEFAULT_GARIMPEIRO_AFFINITIES_FEATURE,
} as const

export const GARIMPEIRO_FEATURE_COPY: Record<GarimpeiroAiFeatureId, { label: string; description: string; data: string }> = {
    "garimpeiro-explanation": {
        label: "Explicação da classe",
        description: "Escreve, em linguagem natural, o \"Por que {classe}?\" da ficha do cliente. Desligado (ou indisponível), o detalhe mostra só as notas",
        data: "Recebe a classe, as notas e os pesos dos sinais, a frequência média, as datas de compra e os nomes das famílias compradas. Nunca valores em dinheiro.",
    },
    "garimpeiro-weights": {
        label: "Sugestão de pesos e cortes",
        description: "Propõe os pesos dos sinais e as notas mínimas das classes. A proposta chega com o selo e só vale depois de salva",
        data: "Recebe só números agregados da base (distribuição de recência, frequência, valor relativo e variedade), sem identificar nenhum cliente.",
    },
    "garimpeiro-affinities": {
        label: "Sugestão de produtos afins",
        description: "Sugere pares de produtos comprados juntos. Os pares chegam inativos, com o selo, e só valem depois de ativados",
        data: "Recebe só os produtos do catálogo e quantos clientes compraram cada combinação. Com o JEV, ele responde sim/não por par e a justificativa sai do CRM.",
    },
}

/**
 * Formulário de um subagente do Garimpeiro (provedor, modelo e instruções-base). A sugestão de produtos
 * afins aceita também o JEV (decisão estruturada).
 */
export function GarimpeiroFeatureForm({ feature, onDirtyChange, readOnly }: { feature: GarimpeiroAiFeatureId; onDirtyChange: (dirty: boolean) => void; readOnly: boolean }) {
    const query = useAiFeature(feature)
    const save = useSaveAiFeature(feature)
    const { providers } = useAiProviderStatuses()
    const allowJev = feature === "garimpeiro-affinities"
    const schema = allowJev ? garimpeiroAffinitiesFeatureSchema : garimpeiroTextFeatureSchema
    const { form, dirty, modelValue, setModel, modelErrors, errorOf } = useFeatureForm<GarimpeiroAffinitiesFeatureSettings>(
        zodResolver(schema) as never,
        DEFAULTS[feature] as GarimpeiroAffinitiesFeatureSettings,
        query.data?.settings as GarimpeiroAffinitiesFeatureSettings | undefined,
        onDirtyChange,
    )
    const copy = GARIMPEIRO_FEATURE_COPY[feature]

    if (query.isLoading) return <Skeleton shape="rect" height="24rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar a configuração" onRetry={() => void query.refetch()} />
    const data = query.data

    return (
        <FeatureFormShell
            id={`ai-${feature}-enabled`}
            label={copy.label}
            description={copy.description}
            enabled={form.watch("enabled")}
            onEnabledChange={(value) => form.setValue("enabled", value, { shouldDirty: true, shouldValidate: true })}
            availability={data.availability}
            dirty={dirty}
            isDefault={data.isDefault}
            pending={save.isPending}
            readOnly={readOnly}
            onUndo={() => form.reset(data.settings as GarimpeiroAffinitiesFeatureSettings)}
            onSave={() =>
                void form.handleSubmit(async (values) => {
                    const saved = await save.mutateAsync(values as never).catch(() => null)
                    if (saved) form.reset(saved.settings as GarimpeiroAffinitiesFeatureSettings)
                })()
            }
        >
            <ProviderModelCard value={modelValue} onChange={setModel} providers={providers} errors={modelErrors} allowJev={allowJev} readOnly={readOnly} />
            <Card title="Instruções" description={copy.data}>
                <TextArea id={`${feature}-instructions`} label="Instruções-base" error={errorOf("instructions")} rows={6} disabled={readOnly} {...form.register("instructions")} />
            </Card>
        </FeatureFormShell>
    )
}
