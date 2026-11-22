"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { ErrorState } from "@/components/feedback/ErrorState"
import { FORM_GRID } from "@/components/crm/form-grid"
import { DEFAULT_KNOWLEDGE_READING_FEATURE, knowledgeReadingFeatureSchema, type KnowledgeReadingFeatureSettings } from "../../schemas"
import { useAiFeature, useAiProviderStatuses, useSaveAiFeature } from "../../hooks/useAi"
import { FeatureFormShell } from "../FeatureFormShell"
import { ProviderModelCard } from "../ProviderModelCard"
import { useFeatureForm } from "../useFeatureForm"

/**
 * Aba "Leitura de documentos": o modelo que lê os documentos da base de conhecimento do Agente
 * Vendedor (PDF e imagem em lotes, Word, texto e planilha) e extrai as sugestões. Sem configuração
 * própria, segue o provedor e o modelo do Agente Vendedor quando ele lê arquivos.
 */
export function KnowledgeReadingFeatureTab({ onDirtyChange, readOnly }: { onDirtyChange: (dirty: boolean) => void; readOnly: boolean }) {
    const query = useAiFeature("knowledge-reading")
    const save = useSaveAiFeature("knowledge-reading")
    const { providers } = useAiProviderStatuses()
    const { form, dirty, modelValue, setModel, modelErrors, errorOf } = useFeatureForm<KnowledgeReadingFeatureSettings>(zodResolver(knowledgeReadingFeatureSchema), DEFAULT_KNOWLEDGE_READING_FEATURE, query.data?.settings, onDirtyChange)

    if (query.isLoading) return <Skeleton shape="rect" height="24rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar a configuração" onRetry={() => void query.refetch()} />
    const data = query.data

    return (
        <FeatureFormShell
            id="ai-knowledge-reading-enabled"
            label="Leitura de documentos"
            description="Lê os catálogos, folhetos e tabelas da Base de conhecimento do Agente Atendente e sugere famílias, fichas e atributos. Sem configuração própria, usa o provedor e o modelo do Agente Atendente quando ele lê PDF e imagem"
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
            <ProviderModelCard value={modelValue} onChange={setModel} providers={providers} errors={modelErrors} requireFiles readOnly={readOnly} />
            <Card title="Instruções" description="O formato de cada etapa (transcrição em Markdown e sugestões em JSON) é acrescentado pelo CRM.">
                <div className={FORM_GRID}>
                    <TextArea
                        id="knowledge-reading-instructions"
                        label="Instruções da leitura"
                        error={errorOf("instructions")}
                        className="sm:col-span-2"
                        rows={6}
                        disabled={readOnly}
                        {...form.register("instructions")}
                    />
                    <TextField
                        id="knowledge-reading-timeout"
                        label="Tempo-limite por lote de páginas (segundos)"
                        error={errorOf("timeoutSeconds")}
                        className="sm:col-span-2"
                        type="number"
                        disabled={readOnly}
                        {...form.register("timeoutSeconds", { valueAsNumber: true })}
                    />
                </div>
            </Card>
        </FeatureFormShell>
    )
}
