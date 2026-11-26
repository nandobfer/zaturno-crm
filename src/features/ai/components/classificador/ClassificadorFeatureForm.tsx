"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextArea } from "@/components/zaturno/textarea"
import { ErrorState } from "@/components/feedback/ErrorState"
import type { ClassificadorAiFeatureId } from "../../constants"
import { CLASSIFICADOR_FEATURE_COPY } from "../../constants"
import {
    DEFAULT_CLASSIFICADOR_AFFINITIES_FEATURE,
    DEFAULT_CLASSIFICADOR_EXPLANATION_FEATURE,
    DEFAULT_CLASSIFICADOR_WEIGHTS_FEATURE,
    classificadorAffinitiesFeatureSchema,
    classificadorTextFeatureSchema,
    type ClassificadorAffinitiesFeatureSettings,
} from "../../schemas"
import { useAiFeature, useAiProviderStatuses, useSaveAiFeature } from "../../hooks/useAi"
import { FeatureFormShell } from "../FeatureFormShell"
import { ProviderModelCard } from "../ProviderModelCard"
import { useFeatureForm } from "../useFeatureForm"

const DEFAULTS = {
    "classificador-explanation": DEFAULT_CLASSIFICADOR_EXPLANATION_FEATURE,
    "classificador-weights": DEFAULT_CLASSIFICADOR_WEIGHTS_FEATURE,
    "classificador-affinities": DEFAULT_CLASSIFICADOR_AFFINITIES_FEATURE,
} as const

/**
 * Formulário de um subagente do Classificador (provedor, modelo e instruções-base). A sugestão de produtos
 * afins aceita também o JEV (decisão estruturada).
 */
export function ClassificadorFeatureForm({ feature, onDirtyChange, readOnly }: { feature: ClassificadorAiFeatureId; onDirtyChange: (dirty: boolean) => void; readOnly: boolean }) {
    const query = useAiFeature(feature)
    const save = useSaveAiFeature(feature)
    const { providers } = useAiProviderStatuses()
    const allowJev = feature === "classificador-affinities"
    const schema = allowJev ? classificadorAffinitiesFeatureSchema : classificadorTextFeatureSchema
    const { form, dirty, modelValue, setModel, modelErrors, errorOf } = useFeatureForm<ClassificadorAffinitiesFeatureSettings>(
        zodResolver(schema) as never,
        DEFAULTS[feature] as ClassificadorAffinitiesFeatureSettings,
        query.data?.settings as ClassificadorAffinitiesFeatureSettings | undefined,
        onDirtyChange,
    )
    const copy = CLASSIFICADOR_FEATURE_COPY[feature]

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
            onUndo={() => form.reset(data.settings as ClassificadorAffinitiesFeatureSettings)}
            onSave={() =>
                void form.handleSubmit(async (values) => {
                    const saved = await save.mutateAsync(values as never).catch(() => null)
                    if (saved) form.reset(saved.settings as ClassificadorAffinitiesFeatureSettings)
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
