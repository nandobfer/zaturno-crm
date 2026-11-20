"use client"

import { Controller, useWatch, type UseFormReturn } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Checkbox } from "@/components/zaturno/checkbox"
import type { CustomFieldTone, CustomFieldType } from "../../constants"
import type { CustomFieldData, CustomFieldInput } from "../../schemas"
import { Field } from "@/components/crm/field"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/** Como o campo aparece na ficha: destacado abaixo do nome (lista = selo, sim/não com tom, data como tempo decorrido). */
export function PresentationFields({ form }: { form: UseFormReturn<CustomFieldInput, unknown, CustomFieldData> }) {
    const tipo = useWatch({ control: form.control, name: "tipo" }) as CustomFieldType
    const destaque = Boolean(useWatch({ control: form.control, name: "apresentacao.destaque" }))
    return (
        <div className="space-y-3 rounded-md border border-default p-3">
            <Controller
                control={form.control}
                name="apresentacao.destaque"
                render={({ field: input }) => (
                    <Checkbox
                        id="cf-destaque"
                        label="Destacar no topo da ficha"
                        helperText='Aparece na faixa abaixo do nome do cliente; sem destaque, em "Informações adicionais".'
                        checked={Boolean(input.value)}
                        onCheckedChange={(checked) => input.onChange(checked === true)}
                    />
                )}
            />
            <AnimatePresence initial={false}>
                {destaque && tipo === "sim_nao" && (
                    <motion.div key="tom" {...reveal} className="overflow-hidden">
                        <Field label="Quando for &quot;sim&quot;" id="cf-tom">
                            <Controller
                                control={form.control}
                                name="apresentacao.tom"
                                render={({ field: input }) => (
                                    <OptionTabs<CustomFieldTone>
                                        id="cf-tom"
                                        aria-label="Tom do sim"
                                        value={(input.value as CustomFieldTone | undefined) ?? "neutro"}
                                        onChange={input.onChange}
                                        options={[
                                            { value: "alerta", label: "Alerta (vermelho)" },
                                            { value: "positivo", label: "Positivo (verde)" },
                                            { value: "neutro", label: "Neutro" },
                                        ]}
                                    />
                                )}
                            />
                        </Field>
                    </motion.div>
                )}
                {destaque && tipo === "data" && (
                    <motion.div key="tempo" {...reveal} className="overflow-hidden">
                        <Controller
                            control={form.control}
                            name="apresentacao.tempoDecorrido"
                            render={({ field: input }) => (
                                <Checkbox
                                    id="cf-tempo"
                                    label="Mostrar também o tempo decorrido"
                                    helperText='Ex.: "Cliente desde 07/11/2023 · há 2 anos".'
                                    checked={Boolean(input.value)}
                                    onCheckedChange={(checked) => input.onChange(checked === true)}
                                />
                            )}
                        />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
