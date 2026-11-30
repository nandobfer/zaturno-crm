"use client"

import { Controller, useFieldArray, useFormContext } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { Plus, Trash2 } from "lucide-react"
import { Button, IconButton } from "@/components/zaturno/button"
import { Combobox } from "@/components/zaturno/combobox"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { DYNAMIC_SEGMENT, GUIDE_ROUTES } from "@/features/guides/catalog/routes"
import { GUIDE_LIMITS } from "@/features/guides/constants"
import type { GuideContentInput } from "@/features/guides/schemas"
import { guideRouteOptionLabel as routeOptionLabel, newGuideAction as newAction } from "@nandobfer/integracoes/guias"

const DESTINATIONS = GUIDE_ROUTES.filter((route) => !route.padrao.includes(DYNAMIC_SEGMENT)).map((route) => ({ value: route.padrao, label: routeOptionLabel(route) }))

/** Botões do passo (ZC-24): até 3, cada um com rótulo e a tela de destino; o guia continua aberto ao navegar. */
export function GuideStepActions({ index }: { index: number }) {
    const form = useFormContext<GuideContentInput>()
    const actions = useFieldArray({ control: form.control, name: `passos.${index}.acoes` })
    const errors = form.formState.errors.passos?.[index]?.acoes
    return (
        <div className="flex flex-col gap-100">
            <p className="text-body-small font-medium text-default">Botões do passo</p>
            <AnimatePresence initial={false}>
                {actions.fields.map((field, at) => (
                    <motion.div key={field.id} layout="position" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-start gap-100 rounded-100 bg-neutral p-100">
                        <div className={`${FORM_GRID} min-w-0 flex-1`}>
                            <TextField label="Rótulo do botão" maxLength={GUIDE_LIMITS.rotuloAcao} isRequired {...form.register(`passos.${index}.acoes.${at}.rotulo`)} error={errors?.[at]?.rotulo?.message} />
                            <Controller
                                control={form.control}
                                name={`passos.${index}.acoes.${at}.destino`}
                                render={({ field: destination, fieldState }) => (
                                    <Combobox label="Tela de destino" placeholder="Busque a tela" options={DESTINATIONS} value={destination.value || undefined} onValueChange={(value) => destination.onChange(value ?? "")} error={fieldState.error?.message} required />
                                )}
                            />
                            <TextField label="Complemento (opcional)" placeholder="?visao=equipe" maxLength={GUIDE_LIMITS.complemento} {...form.register(`passos.${index}.acoes.${at}.complemento`)} error={errors?.[at]?.complemento?.message} helperText="Filtros da tela de destino. Cada aba tem a própria tela." />
                        </div>
                        <IconButton icon={Trash2} label={`Remover o botão ${at + 1}`} size="sm" appearance="subtle" onClick={() => actions.remove(at)} />
                    </motion.div>
                ))}
            </AnimatePresence>
            <div>
                <Button type="button" size="sm" appearance="subtle" iconBefore={Plus} disabled={actions.fields.length >= GUIDE_LIMITS.acoes} onClick={() => actions.append(newAction())}>
                    Adicionar botão
                </Button>
            </div>
        </div>
    )
}
