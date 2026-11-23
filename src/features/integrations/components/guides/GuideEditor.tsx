"use client"

import { useState } from "react"
import { FormProvider, useFieldArray, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Monitor, Plus, Save, Send, Undo2 } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { SortableList } from "@/components/crm/sortable-list"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { GUIDE_LIMITS, GUIDE_PREVIEW_PARAM } from "@/features/guides/constants"
import { guideContentSchema, type GuideContent, type GuideContentInput } from "@/features/guides/schemas"
import { useDiscardGuideDraft, useSaveGuideDraft } from "@/features/guides/hooks/useGuidesAdmin"
import type { GuideDetailDto } from "@/features/guides/types"
import { newNonce, storePreview } from "@/features/guides/utils/selection-bridge"
import { canOpenOnScreen, OpenOnScreenDialog, screenUrl } from "./OpenOnScreenDialog"
import { GuidePublishDialog } from "./GuidePublishDialog"
import { GuideStepFields } from "./GuideStepFields"
import { newStep } from "./guide-form"

/**
 * Editor do guia (ZC-24), com o MESMO schema da API: título e passos (adicionar, remover e reordenar), destaques e
 * botões de cada passo. O rascunho fica no servidor (Salvar rascunho); Desfazer volta para a vigente; Publicar gera
 * a versão nova (o conteúdo do formulário). Prévia abre a tela real com os realces, sem escurecer nada.
 */
export function GuideEditor({ detail }: { detail: GuideDetailDto }) {
    const base: GuideContent = detail.rascunho ?? detail.vigente?.conteudo ?? { titulo: detail.rotaTitulo, passos: [newStep()] }
    const form = useForm<GuideContentInput, unknown, GuideContent>({ resolver: zodResolver(guideContentSchema), mode: "onChange", defaultValues: base })
    const steps = useFieldArray({ control: form.control, name: "passos", keyName: "_key" })
    const save = useSaveGuideDraft(detail.id)
    const discard = useDiscardGuideDraft(detail.id)
    const [publishing, setPublishing] = useState(false)
    const [previewing, setPreviewing] = useState(false)
    const { isDirty, errors } = form.formState
    const leave = useUnsavedChangesGuard({ dirty: isDirty, onDiscard: () => form.reset(base) })

    const saveDraft = form.handleSubmit((conteudo) => save.mutateAsync({ rev: detail.rev, conteudo }).then(() => undefined, () => undefined))
    const openPreview = (slug: string | null) => {
        const nonce = newNonce()
        storePreview(nonce, detail.rota, form.getValues() as GuideContent)
        const url = screenUrl(detail.rota, slug, GUIDE_PREVIEW_PARAM, nonce)
        if (url) window.open(url, "_blank", "noopener")
        setPreviewing(false)
    }
    const reorder = (ids: string[]) => {
        const current = form.getValues("passos")
        const byKey = new Map(steps.fields.map((field, index) => [field._key, current[index]!]))
        steps.replace(ids.map((key) => byKey.get(key)!).filter(Boolean))
    }

    return (
        <FormProvider {...form}>
            <div className="flex flex-col gap-300">
                <TextField label="Título do guia" maxLength={GUIDE_LIMITS.tituloGuia} isRequired {...form.register("titulo")} error={errors.titulo?.message} helperText="Aparece no painel do guia e na lista de conversas do assistente." />
                <SortableList
                    items={steps.fields}
                    getId={(field) => field._key}
                    onReorder={reorder}
                    label="Passos do guia"
                    handleLabel={(field) => `Mover o passo ${steps.fields.indexOf(field) + 1}`}
                    handleTooltip="Arraste para reordenar"
                    renderItem={(field, drag) => <GuideStepFields index={steps.fields.indexOf(field)} rota={detail.rota} handle={drag.handle} canRemove={steps.fields.length > 1} onRemove={() => steps.remove(steps.fields.indexOf(field))} />}
                />
                <AnimatePresence>{errors.passos?.root?.message && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-body-small text-danger">{errors.passos.root.message}</motion.p>}</AnimatePresence>
                <div>
                    <Button type="button" size="sm" iconBefore={Plus} disabled={steps.fields.length >= GUIDE_LIMITS.passos} onClick={() => steps.append(newStep())}>
                        Adicionar passo
                    </Button>
                </div>
                <div className="flex flex-wrap justify-end gap-100 border-t border-default pt-200">
                    {detail.rascunho && detail.vigente && (
                        <Button type="button" appearance="subtle" iconBefore={Undo2} isLoading={discard.isPending} onClick={() => discard.mutate(detail.rev)}>
                            Desfazer
                        </Button>
                    )}
                    {canOpenOnScreen(detail.rota) && (
                        <Button type="button" iconBefore={Monitor} onClick={() => setPreviewing(true)}>
                            Prévia
                        </Button>
                    )}
                    <Button type="button" iconBefore={Save} disabled={!isDirty} isLoading={save.isPending} onClick={() => void saveDraft()}>
                        Salvar rascunho
                    </Button>
                    <Button type="button" appearance="primary" iconBefore={Send} onClick={() => void form.handleSubmit(() => setPublishing(true))()}>
                        Publicar
                    </Button>
                </div>
            </div>
            <GuidePublishDialog open={publishing} onOpenChange={setPublishing} detail={detail} content={() => form.getValues() as GuideContent} onPublished={() => form.reset(form.getValues())} />
            <OpenOnScreenDialog open={previewing} rota={detail.rota} title="Prévia do guia" confirmLabel="Abrir prévia" onOpenChange={setPreviewing} onConfirm={openPreview} />
            <UnsavedChangesDialog {...leave.dialog} />
        </FormProvider>
    )
}
