"use client"

import { motion } from "framer-motion"
import { Card } from "@/components/zaturno/card"
import type { CronJobConfig, PublicFieldDef, PublicFieldValue } from "@/lib/integrations/catalog"
import type { IntegrationDetailDto } from "../../types"
import { CronJobsEditor } from "../CronJobsEditor"
import { cardMotion, type PublicDraft } from "./draft"

interface CronJobsCardProps {
    field: PublicFieldDef
    data: IntegrationDetailDto
    publicValues: PublicDraft
    setPublic: (key: string, value: PublicFieldValue | "") => void
    readOnly: boolean
    canRun: boolean
}

/** Card das rotinas agendadas (campo `cron-jobs`). */
export function CronJobsCard({ field, data, publicValues, setPublic, readOnly, canRun }: CronJobsCardProps) {
    return (
        <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.15 }}>
            <Card title={field.label} description="Executadas por uma única instância do servidor por vez. Horários de Brasília.">
                <CronJobsEditor
                    value={(publicValues[field.key] as CronJobConfig[] | "") || []}
                    onChange={(jobs) => setPublic(field.key, jobs)}
                    states={data.cronStates}
                    disabled={readOnly}
                    savedJobs={(data.publicValues[field.key] as CronJobConfig[] | null) ?? []}
                    canRun={canRun}
                />
            </Card>
        </motion.div>
    )
}
