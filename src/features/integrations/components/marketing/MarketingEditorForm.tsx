"use client"

import { motion } from "framer-motion"
import { DetailHeader, type IntegrationEditorFormProps } from "@nandobfer/integracoes/react"
import { MarketingPolicyCard } from "./MarketingPolicyCard"

/** Página da integração Marketing (ZC-93): só os prazos globais, guardados com histórico na própria política. */
export function MarketingEditorForm({ def, data, readOnly }: IntegrationEditorFormProps) {
    return (
        <motion.div key="form" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22, ease: "easeOut" }} className="flex min-w-0 flex-col gap-6">
            <DetailHeader def={def} data={data} hasAnySecret={false} />
            <MarketingPolicyCard readOnly={readOnly} />
        </motion.div>
    )
}
