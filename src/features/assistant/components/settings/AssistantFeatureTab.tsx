"use client"

import { useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { clearUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQueryClient } from "@tanstack/react-query"
import { AnimatePresence, motion } from "framer-motion"
import { Brain, Plug, Settings2, Sparkles, Wrench } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { ErrorState } from "@/components/feedback/ErrorState"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { assistantFeatureSchema, DEFAULT_ASSISTANT_FEATURE, type AssistantFeatureSettings } from "@/features/ai/schemas"
import { useAiFeature, useAiProviderStatuses, useSaveAiFeature } from "@/features/ai/hooks/useAi"
import { FeatureFormShell } from "@/features/ai/components/FeatureFormShell"
import { useFeatureForm } from "@/features/ai/components/useFeatureForm"
import { ASSISTANT_PATH, ASSISTANT_SECTIONS, type AssistantSection } from "../../constants"
import { assistantKeys } from "../../hooks/useAssistantSessions"
import { useAssistantCatalogRealtime } from "../../hooks/useAssistantSettings"
import { AssistantGeneralSection } from "./AssistantGeneralSection"
import { AssistantToolsSection, TOOL_SEARCH_PARAM } from "./AssistantToolsSection"
import { AssistantMcpSection } from "./AssistantMcpSection"
import { AssistantSkillsSection } from "./AssistantSkillsSection"
import { AssistantMemoriesSection } from "./AssistantMemoriesSection"

const SECTION_ITEMS = [
    { value: "geral", label: "Geral", icon: Settings2 },
    { value: "ferramentas", label: "Ferramentas", icon: Wrench },
    { value: "mcps", label: "MCPs", icon: Plug },
    { value: "skills", label: "Skills", icon: Sparkles },
    { value: "memorias", label: "Memórias", icon: Brain },
] as const

/**
 * Aba "Agente Assistente" (ZC-20) em Integrações › Inteligência artificial, nas seções do Agente Opex: Geral (nome
 * de exibição, provedor, modelo, reserva, título e instruções), Ferramentas (as do MCP do Zaturno, por perfil),
 * MCPs externos, Skills e Memórias (Engramind). Ler: `integrations.ai.view`; gravar: `integrations.ai.edit`.
 */
export function AssistantFeatureTab({ onDirtyChange, readOnly }: { onDirtyChange: (dirty: boolean) => void; readOnly: boolean }) {
    useAssistantCatalogRealtime()
    const query = useAiFeature("assistant")
    const save = useSaveAiFeature("assistant")
    const queryClient = useQueryClient()
    const { providers } = useAiProviderStatuses()
    // Cada seção no caminho (`/administracao/integracoes/ai/assistente/memorias`, ZC-27).
    const { active, go } = useTabRoute<AssistantSection>(ASSISTANT_PATH, ASSISTANT_SECTIONS, { legacyParam: "secao", keepQuery: true })
    const section: AssistantSection = active ?? "geral"
    // A busca da lista de ferramentas só vale na própria seção (ZC-28): sai da URL ao trocar de seção.
    const searchParams = useSearchParams()
    useEffect(() => {
        if (section !== "ferramentas" && searchParams?.has(TOOL_SEARCH_PARAM)) clearUrlFilters([TOOL_SEARCH_PARAM])
    }, [section, searchParams])
    const { form, dirty, modelValue, setModel, modelErrors, errorOf } = useFeatureForm<AssistantFeatureSettings>(zodResolver(assistantFeatureSchema), DEFAULT_ASSISTANT_FEATURE, query.data?.settings, onDirtyChange)

    if (query.isLoading) return <Skeleton shape="rect" height="24rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar a configuração" onRetry={() => void query.refetch()} />
    const data = query.data

    return (
        <FeatureFormShell
            id="ai-assistant-enabled"
            label={form.watch("displayName") || "Agente Assistente"}
            description="Assistente de IA aberto pelo botão flutuante em todas as telas do CRM. Cada pessoa só usa as ferramentas que o perfil dela permite."
            enabled={form.watch("enabled")}
            onEnabledChange={(value) => form.setValue("enabled", value, { shouldDirty: true, shouldValidate: true })}
            availability={data.availability}
            dirty={dirty}
            isDefault={data.isDefault}
            pending={save.isPending}
            readOnly={readOnly}
            onUndo={() => form.reset(data.settings)}
            onSave={() =>
                void form.handleSubmit(async (values) => {
                    const saved = await save.mutateAsync(values).catch(() => null)
                    if (!saved) return
                    form.reset(saved.settings)
                    // Nome e cor do botão: o FAB desta aba reflete na hora.
                    void queryClient.invalidateQueries({ queryKey: assistantKeys.status() })
                })()
            }
        >
            <Tabs label="Seções do Agente Assistente" items={SECTION_ITEMS.map((item) => ({ ...item }))} value={section} onValueChange={(value) => go(value as AssistantSection)} activationMode="manual" className="gap-4">
                <AnimatePresence mode="wait" initial={false}>
                    <TabsPanel key={section} value={section} forceMount asChild>
                        <motion.div {...tabMotionProps} className="space-y-4">
                            {section === "geral" && <AssistantGeneralSection form={form} providers={providers} modelValue={modelValue} setModel={setModel} modelErrors={modelErrors} errorOf={errorOf} readOnly={readOnly} />}
                            {section === "ferramentas" && <AssistantToolsSection form={form} readOnly={readOnly} />}
                            {section === "mcps" && <AssistantMcpSection readOnly={readOnly} />}
                            {section === "skills" && <AssistantSkillsSection readOnly={readOnly} />}
                            {section === "memorias" && <AssistantMemoriesSection readOnly={readOnly} />}
                        </motion.div>
                    </TabsPanel>
                </AnimatePresence>
            </Tabs>
        </FeatureFormShell>
    )
}
