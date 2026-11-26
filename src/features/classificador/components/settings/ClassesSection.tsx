"use client"

import { useEffect, useMemo, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Controller, useFieldArray, useWatch } from "react-hook-form"
import { Lock, Trash2 } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Lozenge } from "@/components/zaturno/lozenge"
import { TextField } from "@/components/zaturno/text-field"
import { IconAction } from "@/components/crm/icon-action"
import { FieldMessage } from "@/components/crm/field"
import { RoleColorSelect } from "@/features/roles/components/RoleColorSelect"
import { SectionShell } from "@/features/sales-agent/components/settings/SectionShell"
import { AI_SUGGESTED_LABEL_SAVE, CLASSES_MAX, CLASSES_MIN, NO_CLASS_LABEL } from "../../constants"
import { classesSectionSchema, type ClassesSection as ClassesValues } from "../../schemas"
import type { ClassificadorSettingsDto } from "../../types"
import { ClassificationPreview } from "./ClassificationPreview"
import { useClassificadorSection } from "./useClassificadorSection"

type Conflict = { campanhas: number; classes: string[]; retry: () => void }

/** "{n} campanhas em rascunho filtram por {classe}. O filtro será removido delas." */
export const classInUseMessage = (campanhas: number, classes: readonly string[]) =>
    `${campanhas} ${campanhas === 1 ? "campanha em rascunho filtra" : "campanhas em rascunho filtram"} por ${classes.join(", ")}. O filtro será removido delas.`

/**
 * Aba Classes: 2 a 6 classes (nome, cor da paleta e nota mínima), ordenadas pela nota mínima. "Sem
 * classe" é fixa. Excluir classe usada em campanhas em rascunho pede confirmação.
 */
export function ClassesSection({ settings, onDirtyChange }: { settings: ClassificadorSettingsDto; onDirtyChange: (dirty: boolean) => void }) {
    const savedClasses = settings.config.classes
    const saved = useMemo<ClassesValues>(() => ({ classes: savedClasses.map((item) => ({ id: item.id, nome: item.nome, cor: item.cor as ClassesValues["classes"][number]["cor"], notaMin: item.notaMin })) }), [savedClasses])
    const [conflict, setConflict] = useState<Conflict | null>(null)
    const { form, dirty, draft, submit, pending, undo } = useClassificadorSection<ClassesValues>({
        resolver: zodResolver(classesSectionSchema),
        saved,
        settings,
        onDirtyChange,
        toPatch: (values) => ({ classes: values }),
        toDraft: (values, config) => ({ ...config, classes: values.classes }),
        onConflict: (details, retry) => {
            const info = (details ?? {}) as { campanhas?: number; classes?: string[] }
            setConflict({ campanhas: info.campanhas ?? 0, classes: info.classes ?? [], retry })
        },
    })
    const { fields, append, remove } = useFieldArray({ control: form.control, name: "classes", keyName: "key" })
    const watched = useWatch({ control: form.control, name: "classes" }) ?? []
    const suggestion = settings.sugestaoIa
    // A proposta da IA entra uma vez por sugestão (depois do reset do salvo).
    const suggestionKey = suggestion ? JSON.stringify(suggestion.notasMinimas) : null
    useEffect(() => {
        if (!suggestionKey) return
        const cuts = (JSON.parse(suggestionKey) as number[]).sort((a, b) => b - a)
        if (cuts.length !== savedClasses.length) return
        savedClasses.forEach((_, index) => form.setValue(`classes.${index}.notaMin`, cuts[index]!, { shouldDirty: true, shouldValidate: true }))
    }, [suggestionKey, savedClasses, form])
    // Ordem pela nota mínima (da maior para a menor), animada ao mudar.
    const order = fields.map((field, index) => ({ field, index })).sort((a, b) => (Number(watched[b.index]?.notaMin) || 0) - (Number(watched[a.index]?.notaMin) || 0))
    const errors = form.formState.errors.classes

    return (
        <SectionShell title="Classes" description="Classes da régua da empresa, da maior nota mínima para a menor. A mais baixa começa em 0 para que todo cliente com nota tenha uma classe." dirty={dirty}
            pending={pending}
            onUndo={undo}
            onSave={() => void submit()}
            action={
                <AnimatePresence initial={false}>
                    {suggestion && (
                        <motion.span key="ai" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.15 }}>
                            <Lozenge appearance="discovery" icon="sparkles">{AI_SUGGESTED_LABEL_SAVE}</Lozenge>
                        </motion.span>
                    )}
                </AnimatePresence>
            }
        >
            <ul className="space-y-2" aria-label="Classes">
                <AnimatePresence initial={false}>
                    {order.map(({ field, index }) => (
                        <motion.li key={field.key} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.2 }} className="space-y-2 rounded-md border p-3">
                            <div className="grid items-start gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
                                <TextField label="Nome da classe" isLabelHidden placeholder="Ex.: Ouro" {...form.register(`classes.${index}.nome`)} error={errors?.[index]?.nome?.message} />
                                <TextField label="Nota mínima" isLabelHidden type="number" min={0} max={100} inputClassName="text-right" {...form.register(`classes.${index}.notaMin`, { valueAsNumber: true })} error={errors?.[index]?.notaMin?.message} />
                                <IconAction icon={Trash2} tone="danger" label="Excluir classe" disabledReason={fields.length <= CLASSES_MIN ? `Mantenha ao menos ${CLASSES_MIN} classes` : null} onClick={() => remove(index)} />
                            </div>
                            <Controller control={form.control} name={`classes.${index}.cor`} render={({ field: color }) => <RoleColorSelect value={color.value} onChange={color.onChange} aria-label="Cor da classe" />} />
                        </motion.li>
                    ))}
                </AnimatePresence>
                <li className="flex items-center justify-between gap-2 rounded-md border border-dashed bg-neutral p-3 text-sm text-subtle">
                    <span className="flex items-center gap-2">
                        <Lock className="h-4 w-4" aria-label="Fixa" /> {NO_CLASS_LABEL}
                    </span>
                    <span className="text-xs">Clientes sem compra na janela de análise</span>
                </li>
            </ul>
            <FieldMessage message={errors?.message ?? errors?.root?.message} />
            <Button size="sm" iconBefore="plus" disabled={fields.length >= CLASSES_MAX} onClick={() => append({ nome: "", cor: "cinza", notaMin: 0 })}>
                Adicionar classe
            </Button>
            <ClassificationPreview draft={draft} />
            <ConfirmDialog
                open={conflict !== null}
                onOpenChange={(open) => !open && setConflict(null)}
                title="Excluir classe?"
                description={conflict ? classInUseMessage(conflict.campanhas, conflict.classes) : ""}
                confirmLabel="Excluir classe"
                cancelLabel="Voltar"
                onConfirm={() => {
                    conflict?.retry()
                    setConflict(null)
                }}
            />
        </SectionShell>
    )
}
