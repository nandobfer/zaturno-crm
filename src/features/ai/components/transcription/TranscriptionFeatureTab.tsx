"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextField } from "@/components/zaturno/text-field"
import { ErrorState } from "@/components/feedback/ErrorState"
import { FORM_GRID } from "@/components/crm/form-grid"
import { DEFAULT_TRANSCRIPTION_FEATURE, transcriptionFeatureSchema, type TranscriptionFeatureSettings } from "../../schemas"
import { useAiFeature, useAiProviderStatuses, useSaveAiFeature } from "../../hooks/useAi"
import { FeatureFormShell } from "../FeatureFormShell"
import { ProviderModelCard } from "../ProviderModelCard"
import { useFeatureForm } from "../useFeatureForm"

/**
 * Aba "Transcrição de áudio": transcreve os áudios recebidos no Atendimento (em todas as empresas,
 * mesmo com o Agente Vendedor desligado). O texto aparece no balão, na prévia, na busca e é o que
 * o Agente Vendedor lê.
 */
export function TranscriptionFeatureTab({ onDirtyChange, readOnly }: { onDirtyChange: (dirty: boolean) => void; readOnly: boolean }) {
    const query = useAiFeature("transcription")
    const save = useSaveAiFeature("transcription")
    const { providers } = useAiProviderStatuses()
    const { form, dirty, modelValue, setModel, modelErrors, errorOf } = useFeatureForm<TranscriptionFeatureSettings>(
        zodResolver(transcriptionFeatureSchema),
        DEFAULT_TRANSCRIPTION_FEATURE,
        query.data?.settings,
        onDirtyChange,
    )

    if (query.isLoading) return <Skeleton shape="rect" height="24rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar a configuração" onRetry={() => void query.refetch()} />
    const data = query.data

    return (
        <FeatureFormShell
            id="ai-transcription-enabled"
            label="Transcrição de áudio"
            description="Transcreve automaticamente, em português, os áudios recebidos dos clientes. O texto aparece abaixo do player, na lista e na busca do Atendimento, e o Agente Atendente responde a partir dele"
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
            <ProviderModelCard value={modelValue} onChange={setModel} providers={providers} errors={modelErrors} transcription readOnly={readOnly} />
            <Card title="Execução" description={'Se a transcrição falhar, o CRM tenta de novo uma vez. Depois disso, o balão mostra "Não foi possível transcrever".'}>
                <div className={FORM_GRID}>
                    <TextField
                        id="transcription-timeout"
                        label="Tempo-limite por tentativa (segundos)"
                        error={errorOf("timeoutSeconds")}
                        type="number"
                        disabled={readOnly}
                        {...form.register("timeoutSeconds", { valueAsNumber: true })}
                    />
                    <TextField id="transcription-language" label="Idioma" value="Português (Brasil)" disabled readOnly />
                </div>
            </Card>
        </FeatureFormShell>
    )
}
