"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Star, Users } from "lucide-react"
import { useFieldArray } from "react-hook-form"
import { Button, IconButton } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { PhoneInput } from "@/components/crm/phone-input"
import { FORM_GRID } from "@/components/crm/form-grid"
import { cn } from "@/lib/zaturno/utils"
import { MAX_CLIENT_CONTACTS } from "../schemas"
import { Field } from "@/components/crm/field"
import type { ClientFormApi } from "./client-form-types"

const itemMotion = {
    initial: { opacity: 0, height: 0 },
    animate: { opacity: 1, height: "auto" },
    exit: { opacity: 0, height: 0 },
    transition: { duration: 0.2, ease: "easeOut" },
} as const

export const EMPTY_CONTACT = { nome: "", cargo: "", celular: "", telefone: "", principal: false }

/**
 * Aba "Contatos" do cadastro: contatos adicionados dinamicamente. Cada contato tem nome e ao menos
 * um telefone — celular (WhatsApp, recebe campanha) e/ou fixo; exatamente um é o principal (o
 * primeiro, se nenhum for marcado).
 */
export function ClientContactsTab({ form }: { form: ClientFormApi }) {
    const { control, register, formState, watch, setValue } = form
    const { fields, append, remove } = useFieldArray({ control, name: "contatos" })
    const contatos = watch("contatos") ?? []
    const errors = formState.errors.contatos
    const principalIndex = Math.max(0, contatos.findIndex((contato) => contato.principal))
    const canAdd = fields.length < MAX_CLIENT_CONTACTS

    const markPrincipal = (target: number) => {
        contatos.forEach((_, index) => setValue(`contatos.${index}.principal`, index === target, { shouldDirty: true }))
    }

    const add = () => append({ ...EMPTY_CONTACT, principal: fields.length === 0 }, { shouldFocus: true })

    if (fields.length === 0) {
        return (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center">
                <Users className="h-8 w-8 text-muted-foreground" aria-hidden />
                <div className="space-y-1">
                    <p className="text-sm font-medium">Nenhum contato adicionado</p>
                    <p className="text-xs text-muted-foreground">Adicione as pessoas com quem a equipe fala, com celular (WhatsApp) e/ou telefone fixo. Você também pode incluí-las depois.</p>
                </div>
                <Button size="sm" iconBefore="plus" onClick={add}>
                    Adicionar contato
                </Button>
            </div>
        )
    }

    return (
        <div className="space-y-3">
            <AnimatePresence initial={false}>
                {fields.map((field, index) => {
                    const isPrincipal = index === principalIndex
                    const rowErrors = errors?.[index]
                    return (
                        <motion.div key={field.id} {...itemMotion} className="overflow-hidden">
                            <div className={cn("space-y-3 rounded-xl border p-4", isPrincipal && "border-primary/40 bg-primary/5")}>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-muted-foreground">Contato {index + 1}</span>
                                    <div className="flex items-center gap-1">
                                        <Button
                                            appearance="subtle"
                                            size="sm"
                                            aria-pressed={isPrincipal}
                                            onClick={() => markPrincipal(index)}
                                            className={cn("h-7 gap-1 px-2 text-xs", isPrincipal && "text-primary")}
                                        >
                                            <Star className={cn("h-3.5 w-3.5", isPrincipal && "fill-current")} aria-hidden />
                                            {isPrincipal ? "Principal" : "Tornar principal"}
                                        </Button>
                                        <IconButton icon="trash-2" label={`Remover contato ${index + 1}`} size="sm" className="not-disabled:hover:text-danger" onClick={() => remove(index)} />
                                    </div>
                                </div>
                                <div className={FORM_GRID}>
                                    <TextField id={`contato-${index}-nome`} label="Nome do contato" error={rowErrors?.nome?.message} autoComplete="off" {...register(`contatos.${index}.nome`)} />
                                    <TextField id={`contato-${index}-cargo`} label="Cargo (opcional)" error={rowErrors?.cargo?.message} autoComplete="off" {...register(`contatos.${index}.cargo`)} />
                                    <Field id={`contato-${index}-celular`} label="Celular (WhatsApp)" error={rowErrors?.celular?.message}>
                                        <PhoneInput id={`contato-${index}-celular`} placeholder="(41) 99999-0000" {...register(`contatos.${index}.celular`)} />
                                    </Field>
                                    <Field id={`contato-${index}-telefone`} label="Telefone fixo" error={rowErrors?.telefone?.message}>
                                        <PhoneInput id={`contato-${index}-telefone`} placeholder="(41) 3333-0000" {...register(`contatos.${index}.telefone`)} />
                                    </Field>
                                </div>
                            </div>
                        </motion.div>
                    )
                })}
            </AnimatePresence>
            {errors?.message && (
                <p role="alert" className="text-xs text-danger">
                    {errors.message}
                </p>
            )}
            <Button size="sm" iconBefore="plus" onClick={add} disabled={!canAdd}>
                {canAdd ? "Adicionar contato" : `Limite de ${MAX_CLIENT_CONTACTS} contatos`}
            </Button>
        </div>
    )
}
