"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ClipboardList, FlaskConical, Pencil, Power } from "lucide-react"
import { toast } from "sonner"
import { listItem } from "@/components/motion/presets"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { useMetaForms, useSetFormActive } from "../../hooks/useMetaLeadAds"
import type { MetaFormListItemDto } from "../../meta-lead-ads/types"
import { MetaFormDialog } from "./MetaFormDialog"
import { MetaSimulationDialog } from "./MetaSimulationDialog"

type Opened = { kind: "configure" | "simulate" | "toggle"; form: MetaFormListItemDto }

export function MetaFormsCard({ canConfigure }: { canConfigure: boolean }) {
    const forms = useMetaForms()
    const setActive = useSetFormActive()
    const [opened, setOpened] = useState<Opened | null>(null)
    const close = () => setOpened(null)
    const toggled = opened?.kind === "toggle" ? opened.form : null
    return (
        <Card icon={<ClipboardList />} title="Formulários" description="Só os formulários ativos criam oportunidades, com os envios feitos depois da ativação." {...guideTarget("marketing.meta-formularios")}>
            {forms.isLoading ? (
                <Skeleton shape="rect" height="8rem" />
            ) : forms.isError || !forms.data ? (
                <ErrorState title="Não foi possível carregar os formulários" description={apiErrorMessage(forms.error, "Tente novamente.")} onRetry={() => void forms.refetch()} />
            ) : forms.data.length === 0 ? (
                <EmptyState icon="file-text" title="Nenhum formulário na página" description="Crie o formulário instantâneo na Meta e use “Atualizar formulários” na página." />
            ) : (
                <ul className="space-y-3" aria-label="Formulários da Meta">
                    <AnimatePresence mode="popLayout" initial={false}>
                        {forms.data.map((form) => (
                            <motion.li key={form.id} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                <FormRow form={form} canConfigure={canConfigure} onOpen={(kind) => setOpened({ kind, form })} />
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            {opened?.kind === "configure" && <MetaFormDialog formId={opened.form.id} onClose={close} />}
            {opened?.kind === "simulate" && <MetaSimulationDialog formId={opened.form.id} onClose={close} />}
            <ConfirmDialog
                open={Boolean(toggled)}
                onOpenChange={(open) => !open && close()}
                title={toggled ? `${toggled.ativo ? "Pausar" : "Ativar"} “${toggled.nome}”?` : ""}
                description={toggled?.ativo ? "Os próximos envios deixam de entrar no funil e não são recuperados. A configuração continua guardada." : "Cada envio feito a partir de agora cria ou atualiza uma oportunidade. Envios anteriores não são importados."}
                confirmLabel={toggled?.ativo ? "Pausar formulário" : "Ativar formulário"}
                appearance={toggled?.ativo ? "danger" : "primary"}
                errorMessage="Não foi possível salvar. Confira a página e a configuração do formulário e tente de novo."
                onConfirm={async () => {
                    if (!toggled) return
                    await setActive.mutateAsync({ id: toggled.id, versao: toggled.versao, ativo: !toggled.ativo })
                    toast.success(toggled.ativo ? "Formulário pausado" : "Formulário ativado")
                    close()
                }}
            />
        </Card>
    )
}

function FormRow({ form, canConfigure, onOpen }: { form: MetaFormListItemDto; canConfigure: boolean; onOpen: (kind: Opened["kind"]) => void }) {
    return (
        <article className="space-y-3 rounded-lg border p-4" aria-label={form.nome}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                    <h3 className="text-sm font-semibold wrap-anywhere">{form.nome}</h3>
                    <p className="text-xs text-muted-foreground wrap-anywhere">
                        {form.paginaNome}
                        {form.pendencias > 0 ? ` · ${form.pendencias} ${form.pendencias === 1 ? "pendência" : "pendências"}` : ""}
                    </p>
                </div>
                <Lozenge appearance={form.ativo ? "success" : "neutral"}>{form.ativo ? "Ativo" : form.configurado ? "Pausado" : "Não configurado"}</Lozenge>
            </div>
            {form.revisar.length > 0 && <Alert appearance="warning">O formulário mudou na Meta. Revise: {form.revisar.join(", ")}.</Alert>}
            {canConfigure && (
                <div className="flex flex-wrap gap-1">
                    <Button type="button" size="sm" appearance="subtle" iconBefore={Pencil} onClick={() => onOpen("configure")}>
                        Configurar
                    </Button>
                    {form.configurado && (
                        <>
                            <Button type="button" size="sm" appearance="subtle" iconBefore={FlaskConical} onClick={() => onOpen("simulate")}>
                                Simular
                            </Button>
                            <Button type="button" size="sm" appearance="subtle" iconBefore={Power} onClick={() => onOpen("toggle")}>
                                {form.ativo ? "Pausar" : "Ativar"}
                            </Button>
                        </>
                    )}
                </div>
            )}
        </article>
    )
}
