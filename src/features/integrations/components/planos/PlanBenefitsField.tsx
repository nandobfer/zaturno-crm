"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { PLAN_BENEFITS_MAX } from "@/features/plans/constants"
import { initialFeatureValue, PLAN_FEATURE_IDS } from "@/features/plans/features"
import type { PlanBenefitInput } from "@/features/plans/schemas"
import { PlanBenefitRow, type BenefitErrors } from "./PlanBenefitRow"

interface PlanBenefitsFieldProps {
    value: PlanBenefitInput[]
    onChange: (value: PlanBenefitInput[]) => void
    errors?: Array<BenefitErrors | undefined>
    error?: string
}

/** Benefícios do plano: cada um aponta para uma feature real com um valor (ao menos um; feature sem repetir). */
export function PlanBenefitsField({ value, onChange, errors, error }: PlanBenefitsFieldProps) {
    const used = new Set(value.map((item) => item.feature))
    const nextFeature = PLAN_FEATURE_IDS.find((id) => !used.has(id))
    return (
        <fieldset className="flex min-w-0 flex-col gap-100">
            <legend className="mb-075 text-body-small font-semibold text-default">Benefícios</legend>
            <p className="text-body-small text-subtle">O rótulo aparece na página inicial; a feature e o valor limitam o uso de quem está no plano. Feature fora da lista fica sem limite.</p>
            <AnimatePresence initial={false}>
                {value.map((item, index) => (
                    <motion.div key={index} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }}>
                        <PlanBenefitRow
                            index={index}
                            value={item}
                            usedFeatures={used}
                            errors={errors?.[index]}
                            canRemove={value.length > 1}
                            onChange={(next) => onChange(value.map((current, i) => (i === index ? next : current)))}
                            onRemove={() => onChange(value.filter((_, i) => i !== index))}
                        />
                    </motion.div>
                ))}
            </AnimatePresence>
            {error && (
                <p role="alert" className="text-body-small text-danger">
                    {error}
                </p>
            )}
            <Button
                type="button"
                appearance="subtle"
                iconBefore="plus"
                className="self-start"
                disabled={value.length >= PLAN_BENEFITS_MAX || !nextFeature}
                onClick={() => nextFeature && onChange([...value, { rotulo: "", feature: nextFeature, valor: initialFeatureValue(nextFeature) }])}
            >
                Adicionar benefício
            </Button>
        </fieldset>
    )
}
