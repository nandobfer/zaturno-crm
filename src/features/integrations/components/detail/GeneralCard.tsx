"use client"

import type { Dispatch, SetStateAction } from "react"
import { motion } from "framer-motion"
import { Card } from "@/components/zaturno/card"
import { Select } from "@/components/zaturno/select"
import { Switch } from "@/components/zaturno/switch"
import { INTEGRATION_ENVIRONMENT_LABELS, type IntegrationEnvironment } from "@/lib/integrations/catalog"
import { cardMotion, FIELD_GRID, type Draft } from "./draft"

interface GeneralCardProps {
    draft: Draft
    setDraft: Dispatch<SetStateAction<Draft>>
    readOnly: boolean
}

const ENVIRONMENT_OPTIONS = (Object.keys(INTEGRATION_ENVIRONMENT_LABELS) as IntegrationEnvironment[]).map((env) => ({
    value: env,
    label: INTEGRATION_ENVIRONMENT_LABELS[env],
}))

/** Card "Geral": ambiente e modo debug. */
export function GeneralCard({ draft, setDraft, readOnly }: GeneralCardProps) {
    return (
        <motion.div {...cardMotion}>
            <Card title="Geral">
                <div className={FIELD_GRID}>
                    <Select
                        label="Ambiente"
                        options={ENVIRONMENT_OPTIONS}
                        value={draft.environment}
                        onValueChange={(environment) => setDraft({ ...draft, environment: environment as IntegrationEnvironment })}
                        disabled={readOnly}
                    />
                    <Switch
                        label="Modo debug"
                        helperText="Registra chamadas, eventos e etapas (retidos por 48h)"
                        checked={draft.debugMode}
                        onCheckedChange={(debugMode) => setDraft({ ...draft, debugMode })}
                        disabled={readOnly}
                        className="sm:pt-300"
                    />
                </div>
            </Card>
        </motion.div>
    )
}
