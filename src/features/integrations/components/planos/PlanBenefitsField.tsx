"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Button, IconButton } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { PLAN_BENEFIT_MAX, PLAN_BENEFITS_MAX } from "@/features/plans/constants"

interface PlanBenefitsFieldProps {
    value: string[]
    onChange: (value: string[]) => void
    errors?: Array<{ message?: string } | undefined>
    error?: string
}

/** Benefícios do plano, um por campo, com adicionar e remover (ao menos um). */
export function PlanBenefitsField({ value, onChange, errors, error }: PlanBenefitsFieldProps) {
    const set = (index: number, text: string) => onChange(value.map((item, i) => (i === index ? text : item)))
    return (
        <fieldset className="flex flex-col gap-100">
            <legend className="mb-075 text-body-small font-semibold text-default">Benefícios</legend>
            <AnimatePresence initial={false}>
                {value.map((item, index) => (
                    <motion.div key={index} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }} className="flex items-start gap-100">
                        <TextField
                            id={`plan-beneficio-${index}`}
                            label={`Benefício ${index + 1}`}
                            isLabelHidden
                            className="flex-1"
                            maxLength={PLAN_BENEFIT_MAX}
                            placeholder="Ex.: Atendimento pelo WhatsApp"
                            value={item}
                            error={errors?.[index]?.message}
                            onChange={(event) => set(index, event.target.value)}
                        />
                        <IconButton type="button" icon="trash-2" appearance="subtle" label={`Remover o benefício ${index + 1}`} disabled={value.length === 1} onClick={() => onChange(value.filter((_, i) => i !== index))} />
                    </motion.div>
                ))}
            </AnimatePresence>
            {error && (
                <p role="alert" className="text-body-small text-danger">
                    {error}
                </p>
            )}
            <Button type="button" appearance="subtle" iconBefore="plus" className="self-start" disabled={value.length >= PLAN_BENEFITS_MAX} onClick={() => onChange([...value, ""])}>
                Adicionar benefício
            </Button>
        </fieldset>
    )
}
