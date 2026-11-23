"use client"

import { useEffect, useRef, useState } from "react"
import { Controller, useFormContext } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowDown, ArrowUp, MousePointerClick, X } from "lucide-react"
import { toast } from "sonner"
import { Button, IconButton } from "@/components/zaturno/button"
import { Combobox } from "@/components/zaturno/combobox"
import { guideTargetById, targetsForRoute } from "@/features/guides/catalog/targets"
import { GUIDE_LIMITS, GUIDE_SELECTION_PARAM } from "@/features/guides/constants"
import type { GuideContentInput } from "@/features/guides/schemas"
import { listenSelectionResult, newNonce, storeSelectionRequest } from "@/features/guides/utils/selection-bridge"
import { canOpenOnScreen, OpenOnScreenDialog, screenUrl } from "./OpenOnScreenDialog"

const move = (list: string[], from: number, to: number) => {
    const next = [...list]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item!)
    return next
}

/**
 * Destaques do passo (ZC-24): nenhum, um ou vários elementos IDENTIFICADOS da tela, na ordem do realce. Escolha na
 * tela real (modo de seleção numa aba nova) ou pela lista; cada item mostra o caminho legível, com ordem e remoção.
 */
export function GuideStepTargets({ index, rota }: { index: number; rota: string }) {
    const form = useFormContext<GuideContentInput>()
    const [choosing, setChoosing] = useState(false)
    const stopListening = useRef<(() => void) | null>(null)
    useEffect(() => () => stopListening.current?.(), [])
    const options = targetsForRoute(rota)

    return (
        <Controller
            control={form.control}
            name={`passos.${index}.alvos`}
            render={({ field, fieldState }) => {
                const value = field.value ?? []
                const setValue = (next: string[]) => field.onChange(next)
                const startSelection = (slug: string | null) => {
                    const nonce = newNonce()
                    storeSelectionRequest(nonce, { rota, passo: form.getValues(`passos.${index}.titulo`) || `Passo ${index + 1}`, alvos: value })
                    const url = screenUrl(rota, slug, GUIDE_SELECTION_PARAM, nonce)
                    setChoosing(false)
                    if (!url) return
                    stopListening.current?.()
                    stopListening.current = listenSelectionResult(nonce, (alvos) => {
                        setValue(alvos.filter((id) => guideTargetById(id)).slice(0, GUIDE_LIMITS.alvos))
                        toast.success("Destaques do passo atualizados pela tela")
                    })
                    window.open(url, "_blank")
                }
                return (
                    <div className="flex flex-col gap-100">
                        <p className="text-body-small font-medium text-default">Destaques do passo</p>
                        <ol className="flex flex-col gap-050" aria-label={`Destaques do passo ${index + 1}`}>
                            <AnimatePresence initial={false}>
                                {value.length === 0 && (
                                    <motion.li key="vazio" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-body-small text-subtle">
                                        Nenhum elemento: o passo mostra só o texto.
                                    </motion.li>
                                )}
                                {value.map((id, at) => (
                                    <motion.li key={id} layout="position" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-100 rounded-100 bg-neutral px-100 py-050 text-body-small">
                                        <span className="font-semibold text-brand">{at + 1}</span>
                                        <span className="min-w-0 flex-1 truncate text-default">{guideTargetById(id)?.caminho ?? id}</span>
                                        <IconButton icon={ArrowUp} label="Subir" size="sm" appearance="subtle" disabled={at === 0} onClick={() => setValue(move(value, at, at - 1))} />
                                        <IconButton icon={ArrowDown} label="Descer" size="sm" appearance="subtle" disabled={at === value.length - 1} onClick={() => setValue(move(value, at, at + 1))} />
                                        <IconButton icon={X} label={`Tirar ${guideTargetById(id)?.caminho ?? id}`} size="sm" appearance="subtle" onClick={() => setValue(value.filter((item) => item !== id))} />
                                    </motion.li>
                                ))}
                            </AnimatePresence>
                        </ol>
                        <div className="flex flex-col gap-100 md:flex-row md:items-end">
                            <div className="min-w-0 flex-1">
                                <Combobox
                                    label="Escolher da lista"
                                    placeholder="Busque o elemento"
                                    options={options.filter((target) => !value.includes(target.id)).map((target) => ({ value: target.id, label: target.caminho }))}
                                    value={undefined}
                                    onValueChange={(id) => id && value.length < GUIDE_LIMITS.alvos && setValue([...value, id])}
                                    disabled={value.length >= GUIDE_LIMITS.alvos}
                                    emptyText="Nenhum elemento identificado nesta tela"
                                    error={fieldState.error?.message}
                                />
                            </div>
                            {canOpenOnScreen(rota) && (
                                <Button type="button" iconBefore={MousePointerClick} disabled={value.length >= GUIDE_LIMITS.alvos} onClick={() => setChoosing(true)}>
                                    Escolher na tela
                                </Button>
                            )}
                        </div>
                        <OpenOnScreenDialog open={choosing} rota={rota} title="Escolher na tela" confirmLabel="Abrir modo de seleção" onOpenChange={setChoosing} onConfirm={startSelection} />
                    </div>
                )
            }}
        />
    )
}
