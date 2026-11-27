"use client"

import { useEffect } from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { AI_BILLING_MODE_LABELS, AI_BILLING_MODES, aiKeyBillingSchema, type AiBillingMode, type AiKeyBilling } from "@/features/ai-billing/schemas"
import type { AiApiKeyDto } from "../../api-keys"
import type { useAiApiKeyMutations } from "../../hooks/useAiApiKeys"
import { CreditsFields, SubscriptionFields } from "./ApiKeyBillingFields"

const FORM_ID = "ai-api-key-billing-form"
const MODE_OPTIONS = AI_BILLING_MODES.map((value) => ({ value, label: AI_BILLING_MODE_LABELS[value] }))

const MODE_HELP: Record<AiBillingMode, string> = {
    usage: "O custo efetivo é o custo de tabela de cada chamada.",
    subscription:
        "A mensalidade é rateada por dia e dividida pelo uso total da assinatura no dia (no OpenCode Go e no Command Code, o uso fora do CRM também consome o plano). Chaves da mesma conta contam a mensalidade uma vez. Dias sem uso aparecem como ociosidade.",
    credits: "O custo efetivo é o custo de tabela × (valor pago ÷ valor de face). Fora da validade ou com os créditos esgotados, vale o custo de tabela.",
}

/** Valores iniciais de cada modalidade (mantém o plano salvo quando a modalidade é a mesma). */
export function billingDefaults(mode: AiBillingMode, current: AiKeyBilling | null): AiKeyBilling {
    if (current?.mode === mode) return current
    if (mode === "subscription") return { mode, amount: 10, currency: "USD", renewalDay: new Date().getDate(), iofPercent: null }
    if (mode === "credits") return { mode, faceValueUsd: 100, paidAmount: 0, paidCurrency: "USD", startsAt: null, expiresAt: null, exhaustedAt: null }
    return { mode: "usage" }
}

interface ApiKeyBillingDialogProps {
    target: AiApiKeyDto | null
    open: boolean
    onOpenChange: (open: boolean) => void
    mutations: ReturnType<typeof useAiApiKeyMutations>
}

/**
 * Plano de cobrança da chave (ZC-63, portado do Opex OPE-203): Pago por uso, Assinatura ou Créditos. Trocar o plano
 * recalcula o custo efetivo de todas as chamadas da chave; o custo de tabela gravado não muda.
 */
export function ApiKeyBillingDialog({ target, open, onOpenChange, mutations }: ApiKeyBillingDialogProps) {
    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={`Plano de cobrança${target ? ` — ${target.name}` : ""}`}
            description="Define o custo efetivo das chamadas de IA que esta chave atender, em todos os agentes e usos."
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button type="submit" form={FORM_ID} appearance="primary" isLoading={mutations.billing.isPending} disabled={!target}>
                        Salvar plano
                    </Button>
                </>
            }
        >
            {open && target ? <BillingForm target={target} onDone={() => onOpenChange(false)} mutations={mutations} /> : null}
        </Modal>
    )
}

function BillingForm({ target, onDone, mutations }: { target: AiApiKeyDto; onDone: () => void; mutations: ReturnType<typeof useAiApiKeyMutations> }) {
    const form = useForm<AiKeyBilling>({ resolver: zodResolver(aiKeyBillingSchema), mode: "onChange", defaultValues: target.billing })
    const values = useWatch({ control: form.control }) as AiKeyBilling
    const errors = form.formState.errors as Record<string, { message?: string }>

    useEffect(() => {
        form.reset(target.billing)
    }, [target, form])

    const changeMode = (mode: AiBillingMode) => form.reset(billingDefaults(mode, target.billing), { keepDefaultValues: true })

    const submit = form.handleSubmit(async (billing) => {
        const done = await mutations.billing.mutateAsync({ id: target.id, billing }).then(
            () => true,
            () => false,
        )
        if (done) onDone()
    })

    return (
        <form
            id={FORM_ID}
            noValidate
            // A página da integração já é um <form>: o envio daqui não pode chegar até ela (o React propaga pelo portal).
            onSubmit={(event) => {
                event.stopPropagation()
                void submit(event)
            }}
            className="space-y-4 pb-2"
        >
            <OptionTabs id="billing-mode" aria-label="Modalidade de cobrança" options={MODE_OPTIONS} value={values.mode} onChange={changeMode} className="w-full" />
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={values.mode} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="space-y-4">
                    <p className="text-body-small text-subtle">{MODE_HELP[values.mode]}</p>
                    {values.mode === "subscription" ? <SubscriptionFields control={form.control} register={form.register} errors={errors} currency={values.currency ?? "USD"} /> : null}
                    {values.mode === "credits" ? <CreditsFields control={form.control} register={form.register} errors={errors} paidCurrency={values.paidCurrency ?? "USD"} /> : null}
                </motion.div>
            </AnimatePresence>
        </form>
    )
}
