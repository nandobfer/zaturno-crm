"use client"

import { motion } from "framer-motion"
import { DetailHeader, type IntegrationEditorFormProps } from "@nandobfer/integracoes/react"
import { DefaultIntegrationSections } from "../detail/DefaultIntegrationSections"
import { GoogleAdsAppCard } from "./GoogleAdsAppCard"
import { MarketingPolicyCard } from "./MarketingPolicyCard"

/** Página da integração Marketing: aplicativo do Google Ads (ZC-98) e prazos globais (ZC-93), estes com histórico na própria política. */
export function MarketingEditorForm(props: IntegrationEditorFormProps) {
    const { def, data, readOnly } = props
    return (
        <motion.div key="form" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22, ease: "easeOut" }} className="flex min-w-0 flex-col gap-6">
            <DetailHeader def={def} data={data} hasAnySecret />
            <GoogleAdsAppCard />
            <DefaultIntegrationSections {...props} />
            <MarketingPolicyCard readOnly={readOnly} />
        </motion.div>
    )
}
