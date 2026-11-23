"use client"

import { useImperativeHandle, useState, type Ref } from "react"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { TextField } from "@/components/zaturno/text-field"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { useFormTabErrors } from "@/components/crm/form-tab-errors"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { useErrorFocus } from "@/hooks/useErrorFocus"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { DEFAULT_LANDING_CONTENT } from "@/features/landing/content"
import { LANDING_LIMITS, LANDING_UNCHANGED_MESSAGE } from "@/features/landing/constants"
import { usePublishLanding } from "@/features/landing/hooks/useLanding"
import { landingPublishSchema, type LandingContent } from "@/features/landing/schemas"
import type { LandingVersionDto } from "@/features/landing/types"
import { sameLandingContent } from "@/features/landing/utils/landing-content"
import { LandingTabFields } from "./LandingTabFields"
import { LANDING_PATH, LANDING_TABS, landingErrorTabs, type LandingForm, type LandingTab } from "./landing-form"

/** Pedido do histórico: carregar uma versão no rascunho (com confirmação se houver alteração não publicada). */
export interface LandingEditorHandle {
    restore: (version: LandingVersionDto) => void
}

interface LandingContentEditorProps {
    vigente: LandingVersionDto | null
    ref?: Ref<LandingEditorHandle>
}

/**
 * Rascunho da próxima versão da página de apresentação, a partir da vigente (ou do conteúdo de fábrica). "Voltar para
 * a vigente" descarta o rascunho; restaurar uma versão do histórico a carrega no rascunho, para publicar como versão
 * nova. Nada do histórico se perde. Conteúdo igual ao da vigente não é publicado.
 */
export function LandingContentEditor({ vigente, ref }: LandingContentEditorProps) {
    const publish = usePublishLanding()
    const base: LandingForm = { conteudo: vigente?.conteudo ?? DEFAULT_LANDING_CONTENT, notas: "" }
    const form = useForm<LandingForm>({ resolver: zodResolver(landingPublishSchema), defaultValues: base, mode: "onChange" })
    const { errors, isDirty, submitCount } = form.formState
    // Cada parte da página no caminho (`/administracao/integracoes/landing/rodape`, ZC-27).
    const tabRoute = useTabRoute<LandingTab>(LANDING_PATH, LANDING_TABS.map((item) => item.value), { legacyParam: "aba" })
    const tab: LandingTab = tabRoute.active ?? "secoes"
    const setTab = tabRoute.go
    const [pending, setPending] = useState<{ conteudo: LandingContent; notas: string } | null>(null)
    const [unchanged, setUnchanged] = useState(false)
    const [restoredFrom, setRestoredFrom] = useState<number | null>(null)
    const [replacing, setReplacing] = useState<LandingVersionDto | null>(null)
    const { ref: groupRef, focusError } = useErrorFocus<HTMLDivElement>()
    const tabsWithErrors = useFormTabErrors({ errors, submitCount, tabsWithErrors: landingErrorTabs, activeTab: tab, setActiveTab: setTab, focusError })
    const backToCurrent = () => {
        form.reset(base)
        setUnchanged(false)
        setRestoredFrom(null)
    }
    const leave = useUnsavedChangesGuard({ dirty: isDirty, onDiscard: backToCurrent })

    const applyRestore = (version: LandingVersionDto) => {
        // A vigente continua como base: o rascunho fica "alterado" e "Voltar para a vigente" desfaz.
        form.reset({ conteudo: version.conteudo, notas: "" }, { keepDefaultValues: true })
        setUnchanged(false)
        setRestoredFrom(version.versao)
    }
    useImperativeHandle(ref, () => ({
        restore: (version) => {
            if (form.formState.isDirty) setReplacing(version)
            else applyRestore(version)
        },
    }))

    const requestPublish = () =>
        void form.handleSubmit(
            (values) => {
                const output = landingPublishSchema.parse(values)
                const same = sameLandingContent(output.conteudo, base.conteudo)
                setUnchanged(same)
                if (!same) setPending(output)
            },
            () => focusError(),
        )()

    const next = (vigente?.versao ?? 0) + 1
    return (
        // Sem <form>: o card fica dentro do formulário da integração (form aninhado é HTML inválido).
        <div ref={groupRef} role="group" className="flex flex-col gap-300" aria-label="Nova versão da página de apresentação">
            <AnimatePresence initial={false}>
                {restoredFrom !== null && (
                    <motion.p key="restored" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden rounded-100 bg-information px-150 py-100 text-body text-default" role="status">
                        Rascunho com o conteúdo da versão {restoredFrom}. Publique para que ele volte a valer, como versão {next}.
                    </motion.p>
                )}
            </AnimatePresence>
            <Tabs label="Partes da página" items={LANDING_TABS.map((item) => ({ ...item, hasError: tabsWithErrors.has(item.value) }))} value={tab} onValueChange={(value) => setTab(value as LandingTab)}>
                <div className="pt-300">
                    <AnimatePresence mode="wait" initial={false}>
                        <TabsPanel value={tab} key={tab} forceMount>
                            <motion.div {...tabMotionProps}>
                                <LandingTabFields form={form} tab={tab} disabled={publish.isPending} />
                            </motion.div>
                        </TabsPanel>
                    </AnimatePresence>
                </div>
            </Tabs>
            <TextField id="landing-notas" label="Resumo das mudanças (opcional)" maxLength={LANDING_LIMITS.notes} disabled={publish.isPending} error={errors.notas?.message} {...form.register("notas")} />
            {unchanged && (
                <p role="alert" className="text-body text-danger">
                    {LANDING_UNCHANGED_MESSAGE}
                </p>
            )}
            <div className="flex flex-wrap justify-end gap-100 border-t border-default pt-300">
                <Button type="button" iconBefore="undo-2" disabled={!isDirty || publish.isPending} onClick={backToCurrent}>
                    {vigente ? "Voltar para a vigente" : "Voltar para o de fábrica"}
                </Button>
                <Button type="button" appearance="primary" iconBefore="send" disabled={!isDirty} isLoading={publish.isPending} onClick={requestPublish}>
                    Publicar nova versão
                </Button>
            </div>
            <ConfirmDialog
                open={pending !== null}
                onOpenChange={(open) => !open && setPending(null)}
                title="Publicar nova versão?"
                description={`A página de apresentação passa a usar a versão ${next} imediatamente. Versões publicadas não podem ser editadas, mas qualquer uma pode ser restaurada depois.`}
                confirmLabel="Publicar"
                appearance="primary"
                onConfirm={async () => {
                    if (pending) await publish.mutateAsync(pending)
                }}
                errorMessage="Não foi possível publicar. Tente novamente."
            />
            <ConfirmDialog
                open={replacing !== null}
                onOpenChange={(open) => !open && setReplacing(null)}
                title="Substituir o rascunho?"
                description={`As alterações que ainda não foram publicadas serão trocadas pelo conteúdo da versão ${replacing?.versao ?? ""}.`}
                confirmLabel="Substituir"
                appearance="primary"
                onConfirm={() => {
                    if (replacing) applyRestore(replacing)
                    setReplacing(null)
                }}
            />
            <UnsavedChangesDialog {...leave.dialog} />
        </div>
    )
}
