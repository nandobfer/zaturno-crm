"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Controller, useFormContext, useWatch } from "react-hook-form"
import { FORM_GRID } from "@/components/crm/form-grid"
import { MultiAutocomplete } from "@/components/crm/multi-autocomplete"
import { Select } from "@/components/zaturno/select"
import { DISTRIBUTION_LABELS, DISTRIBUTIONS, FALLBACK_DISTRIBUTIONS } from "../../meta-lead-ads/constants"
import type { MetaFormConfigInput } from "../../meta-lead-ads/schemas"
import type { MetaFormDetailDto } from "../../meta-lead-ads/types"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }
const toOptions = (items: ReadonlyArray<{ id: string; label: string }>) => items.map((item) => ({ value: item.id, label: item.label }))
const modes = (values: readonly (keyof typeof DISTRIBUTION_LABELS)[]) => values.map((value) => ({ value, label: DISTRIBUTION_LABELS[value] }))

export function MetaFormDestination({ detail }: { detail: MetaFormDetailDto }) {
    const { control, setValue, formState } = useFormContext<MetaFormConfigInput>()
    const { errors } = formState
    const [distribuicao, alternativa] = useWatch({ control, name: ["distribuicao", "alternativa"] })
    const mode = distribuicao === "carteira" ? alternativa : distribuicao
    return (
        <section className="space-y-4" aria-labelledby="meta-destino">
            <h3 id="meta-destino" className="text-sm font-semibold">
                Destino da oportunidade
            </h3>
            <div className={FORM_GRID}>
                <Controller control={control} name="coluna" render={({ field }) => <Select label="Coluna do funil" isRequired options={toOptions(detail.colunas)} value={field.value} onValueChange={field.onChange} error={errors.coluna?.message} />} />
                {detail.filiais.length > 0 && <Controller control={control} name="filialId" render={({ field }) => <Select label="Filial" isRequired options={toOptions(detail.filiais)} value={field.value ?? ""} onValueChange={field.onChange} error={errors.filialId?.message} />} />}
                <Controller
                    control={control}
                    name="distribuicao"
                    render={({ field }) => (
                        <Select
                            label="Quem recebe"
                            isRequired
                            options={modes(DISTRIBUTIONS)}
                            value={field.value}
                            onValueChange={(value) => {
                                field.onChange(value)
                                setValue("alternativa", value === "carteira" ? "sem_responsavel" : null, { shouldValidate: true })
                            }}
                            helperText="Cliente com vendedor na carteira sempre vai para ele, se puder receber."
                            error={errors.distribuicao?.message}
                        />
                    )}
                />
                {distribuicao === "carteira" && (
                    <Controller control={control} name="alternativa" render={({ field }) => <Select label="Sem vendedor da carteira" isRequired options={modes(FALLBACK_DISTRIBUTIONS)} value={field.value ?? ""} onValueChange={field.onChange} error={errors.alternativa?.message} />} />
                )}
            </div>
            <AnimatePresence initial={false} mode="wait">
                {mode === "fixo" && (
                    <motion.div key="fixo" {...reveal}>
                        <Controller control={control} name="vendedorId" render={({ field }) => <Select label="Vendedor" isRequired options={toOptions(detail.vendedores)} value={field.value ?? ""} onValueChange={field.onChange} error={errors.vendedorId?.message} />} />
                    </motion.div>
                )}
                {mode === "rodizio" && (
                    <motion.div key="rodizio" {...reveal} className="space-y-1">
                        <p className="text-sm font-medium">Vendedores do rodízio</p>
                        <Controller control={control} name="rodizio" render={({ field }) => <MultiAutocomplete aria-label="Vendedores do rodízio" options={toOptions(detail.vendedores)} value={field.value} onChange={field.onChange} hideSelected aria-invalid={Boolean(errors.rodizio)} />} />
                        <p className={errors.rodizio ? "text-xs text-danger" : "text-xs text-muted-foreground"}>{errors.rodizio?.message ?? errors.rodizio?.root?.message ?? "A vez segue a ordem escolhida e pula quem não pode receber."}</p>
                    </motion.div>
                )}
            </AnimatePresence>
        </section>
    )
}
