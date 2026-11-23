"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Activity, Database, TextCursorInput } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Tabs, TabsPanel, type TabItem } from "@/components/zaturno/tabs"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { settingsPath, type ClientProfileSettingsTab as FichaTab } from "@/features/settings/tabs"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import type { CustomFieldDto } from "../../types"
import { useCustomFieldSettings, useCustomFieldsRealtime } from "../../hooks/useCustomFields"
import { CustomFieldFormDialog } from "./CustomFieldFormDialog"
import { CompanyFieldsSection } from "./CompanyFieldsSection"
import { SourceFieldToggles } from "./SourceFieldToggles"
import { SourcePanelToggles } from "./SourcePanelToggles"
import { PurchaseStatusCard } from "@/features/clients/components/settings/PurchaseStatusCard"
import { PurchaseProfileCard } from "@/features/clients/components/settings/PurchaseProfileCard"

type FieldSettings = NonNullable<ReturnType<typeof useCustomFieldSettings>["data"]>

/** Nome da sub-aba da fonte; sem fonte (ou nada dela a configurar), ela não existe. */
function sourceNameOf(data: FieldSettings): string | undefined {
    const linked = data.campos.filter((field) => field.preenchidoPor === "fonte" && Boolean(field.colunaFonte))
    const showPanels = (data.fonteClientes?.paineis.length ?? 0) > 0
    const showSourceFields = Boolean(data.fonteClientes?.colunas.length)
    const showPausedFields = Boolean(data.fontePausada) && !showSourceFields && linked.some((field) => !field.arquivado)
    return showPanels || showSourceFields ? data.fonteClientes?.nome : showPausedFields ? data.fontePausada?.nome : undefined
}

/**
 * Aba "Ficha do cliente" das Configurações, em sub-abas: a da fonte (painéis e dados da fonte,
 * ligar/ordem; só com fonte), "Campos da empresa" (criar, editar, arquivar/restaurar e ordenar arrastando)
 * e "Situação de compra" (empresa e filiais). Alterar com `settings.clientprofile.manage`; só ver com `.view`.
 * Cada sub-aba no caminho (`/{empresa}/configuracoes/ficha/fonte|campos|situacao`, ZC-27).
 */
export function ClientProfileTab({ secao }: { secao: string | null }) {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const canManage = can("settings.clientprofile.manage")
    const { data, isLoading, isError, error, refetch } = useCustomFieldSettings()
    useCustomFieldsRealtime()
    const [editing, setEditing] = useState<CustomFieldDto | "novo" | null>(null)
    const sourceName = data ? sourceNameOf(data) : undefined
    const visible: FichaTab[] | null = isLoading || !data ? null : [...(sourceName ? ["fonte" as const] : []), "campos", "situacao"]
    const { active: tab, go } = useTabRoute<FichaTab>(settingsPath(slug, "ficha"), visible, secao)

    if (isLoading || (data && !tab)) {
        return (
            <div className="space-y-3 rounded-md border bg-card p-4" aria-busy="true">
                <Skeleton shape="rect" height="1.5rem" width="33%" />
                {Array.from({ length: 3 }, (_, index) => (
                    <Skeleton key={index} shape="rect" height="3rem" />
                ))}
            </div>
        )
    }
    if (isError || !data) {
        return (
            <div className="rounded-md border bg-card">
                <ErrorState title="Não foi possível carregar os campos" description={apiErrorMessage(error, "Tente novamente em instantes.")} onRetry={() => void refetch()} />
            </div>
        )
    }

    // Ligados a uma coluna da fonte: seção "Dados do {fonte}" (ligar/desligar). O resto: campos da empresa.
    const isLinked = (field: CustomFieldDto) => field.preenchidoPor === "fonte" && Boolean(field.colunaFonte)
    const linked = data.campos.filter(isLinked)
    const company = data.campos.filter((field) => !isLinked(field))
    const fonte = data.fonteClientes?.nome ?? null
    const full = data.campos.filter((field) => !field.arquivado).length >= data.limite
    const showSourceFields = Boolean(data.fonteClientes?.colunas.length)
    const showPausedFields = Boolean(data.fontePausada) && !showSourceFields && linked.some((field) => !field.arquivado)
    if (!tab) return null

    const fieldsSection = (
        <CompanyFieldsSection
            entidade="clientes"
            title="Campos da empresa"
            description={
                <>
                    Preenchidos pelas pessoas (ficha, cadastro, planilha){fonte && data.fonteClientes?.colunas.length === 0 ? ` ou pelo ${fonte} pela chave` : ""}. {data.campos.filter((field) => !field.arquivado).length} de {data.limite} campos ativos.
                </>
            }
            emptyDescription="Crie campos como potencial de compra, ramo de atividade ou data de renovação do contrato"
            fields={company}
            // A ordem é de todos os ativos: os da fonte seguem depois, na ordem deles.
            trailingIds={linked.filter((field) => !field.arquivado).map((field) => field.id)}
            full={full}
            fonte={fonte}
            canManage={canManage}
            onEdit={setEditing}
        />
    )

    const items: TabItem[] = [
        ...(sourceName ? [{ value: "fonte", label: sourceName, icon: Database }] : []),
        { value: "campos", label: "Campos da empresa", icon: TextCursorInput },
        { value: "situacao", label: "Situação de compra", icon: Activity },
    ]

    return (
        <Tabs label="Ficha do cliente" items={items} value={tab} onValueChange={(value) => go(value as FichaTab)} className="gap-4">
            <AnimatePresence mode="wait" initial={false}>
                <TabsPanel value={tab} key={tab} forceMount asChild>
                    <motion.div {...tabMotionProps} className="space-y-4">
                        {tab === "fonte" ? (
                            <>
                                <SourcePanelToggles fonte={data.fonteClientes?.nome ?? null} paineis={data.fonteClientes?.paineis ?? []} canManage={canManage} />
                                {showSourceFields && data.fonteClientes && (
                                    <SourceFieldToggles fonte={data.fonteClientes.nome} colunas={data.fonteClientes.colunas} linked={linked} canManage={canManage} full={full} onEdit={setEditing} />
                                )}
                                {showPausedFields && data.fontePausada && (
                                    <SourceFieldToggles fonte={data.fontePausada.nome} colunas={data.fontePausada.colunas} linked={linked} canManage={canManage} full={full} onEdit={setEditing} paused={data.fontePausada.motivo} />
                                )}
                            </>
                        ) : tab === "campos" ? (
                            fieldsSection
                        ) : (
                            <>
                                <PurchaseStatusCard canManage={canManage} />
                                <PurchaseProfileCard canManage={canManage} />
                            </>
                        )}
                    </motion.div>
                </TabsPanel>
            </AnimatePresence>
            <CustomFieldFormDialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} field={editing && editing !== "novo" ? editing : undefined} source={data.fonteClientes} />
        </Tabs>
    )
}
