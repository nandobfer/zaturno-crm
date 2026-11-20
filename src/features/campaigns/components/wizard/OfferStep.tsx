"use client"

import { AnimatePresence, motion } from "framer-motion"
import { useController, useFormContext } from "react-hook-form"
import { Megaphone } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { tabSwap } from "@/components/motion/presets"
import { CAMPAIGN_OFFER_MODES, CAMPAIGN_OFFER_MODE_LABEL, type CampaignOfferMode } from "../../constants"
import type { CampaignData, CampaignInput } from "../../schemas"
import { OfferPicker } from "./offer/OfferPicker"
import { ProductsPicker } from "./offer/ProductsPicker"
import { FieldMessage, INVALID_RING } from "@/components/crm/field"
import { cn } from "@/lib/utils"
import { issueFor, type WizardIssue } from "../../utils/wizard-issues"

const MODE_OPTIONS = CAMPAIGN_OFFER_MODES.map((value) => ({ value, label: CAMPAIGN_OFFER_MODE_LABEL[value] }))

/**
 * Etapa 2: o que a campanha divulga — uma oferta cadastrada, produtos avulsos (preço cheio) ou nada
 * (campanha institucional ou de relacionamento). Nenhuma opção impede o envio.
 */
export function OfferStep({ readOnly, issues = [] }: { readOnly: boolean; issues?: readonly WizardIssue[] }) {
    const { control } = useFormContext<CampaignInput, unknown, CampaignData>()
    const { field: oferta } = useController({ control, name: "oferta" })
    const { field: offerId } = useController({ control, name: "offerId" })
    const modo: CampaignOfferMode = oferta.value?.modo ?? "oferta"
    const productIds = oferta.value?.productIds ?? []
    const offerError = issueFor(issues, "offerId")
    const productsError = issueFor(issues, "oferta.productIds")

    return (
        <div className="space-y-4">
            <OptionTabs aria-label="O que a campanha divulga" options={MODE_OPTIONS} value={modo} onChange={(next) => oferta.onChange({ modo: next, productIds })} disabled={readOnly} size="md" />
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={modo} variants={tabSwap} initial="hidden" animate="visible" exit="exit">
                    {modo === "oferta" && (
                        <div data-field="offerId" data-invalid={offerError ? "true" : undefined} className={cn("space-y-1.5 rounded-md", offerError && INVALID_RING)}>
                            <OfferPicker value={offerId.value ?? null} onChange={offerId.onChange} readOnly={readOnly} />
                            <FieldMessage message={offerError} />
                        </div>
                    )}
                    {modo === "produtos" && (
                        <div data-field="oferta.productIds" data-invalid={productsError ? "true" : undefined} className={cn("space-y-1.5 rounded-md", productsError && INVALID_RING)}>
                            <ProductsPicker value={productIds} onChange={(next) => oferta.onChange({ modo, productIds: next })} readOnly={readOnly} />
                            <FieldMessage message={productsError} />
                        </div>
                    )}
                    {modo === "nenhuma" && (
                        <div className="flex items-start gap-3 rounded-md border border-dashed bg-muted/30 p-4 text-sm">
                            <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                            <div className="space-y-1">
                                <p className="font-medium">Campanha sem oferta</p>
                                <p className="text-xs text-muted-foreground">
                                    A campanha não divulga produto (ex.: institucional ou de relacionamento). Se a mensagem usar dados da oferta, o sistema avisa antes de enviar para aprovação.
                                </p>
                            </div>
                        </div>
                    )}
                </motion.div>
            </AnimatePresence>
        </div>
    )
}
