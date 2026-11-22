"use client"

import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { OptionTabs } from "@/components/crm/option-tabs"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Field } from "@/components/crm/field"
import {
    AGENT_PORTFOLIO_RULE_LABELS,
    AGENT_PORTFOLIO_RULES,
    salesAgentDashboardSchema,
    type SalesAgentDashboardInput,
} from "@/features/dashboard-settings/schemas"
import type { DashboardSettingsDto } from "@/features/dashboard-settings/types"
import { settingsInput } from "@/features/dashboard-settings/utils"
import { useSaveDashboardSettings } from "../../hooks/useDashboardSettings"
import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"

const hint = { initial: { opacity: 0, y: -2 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: 2 }, transition: { duration: 0.16 } }

/** Aba "Agente Vendedor" do dashboard: regra da carteira. */
export function SalesAgentDashboardCard({ settings, canEdit }: { settings: DashboardSettingsDto; canEdit: boolean }) {
    const save = useSaveDashboardSettings()
    const form = useForm<SalesAgentDashboardInput>({ resolver: zodResolver(salesAgentDashboardSchema), values: { carteira: settings.agenteVendedor.carteira }, mode: "onChange" })
    const submit = form.handleSubmit((input) => save.mutate({ input: settingsInput(settings, { agenteVendedor: input }), successMessage: "Configuração do Agente Atendente atualizada." }))
    const carteira = useWatch({ control: form.control, name: "carteira" })
    const dirty = carteira !== settings.agenteVendedor.carteira

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="agente-vendedor-dashboard-title">
            <h2 id="agente-vendedor-dashboard-title" className="text-sm font-semibold">
                {SALES_AGENT_NAME}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Quais atendimentos entram na aba Agente Atendente do dashboard para quem tem a carteira restrita.</p>
            <form onSubmit={submit} className="mt-3 space-y-3" noValidate>
                <div className={FORM_GRID}>
                    <Field labelClassName="text-xs font-semibold" id="agente-carteira" label="Carteira nos atendimentos" error={form.formState.errors.carteira?.message}>
                        <Controller
                            control={form.control}
                            name="carteira"
                            render={({ field }) => (
                                <OptionTabs id="agente-carteira" aria-label="Carteira nos atendimentos" value={field.value} onChange={field.onChange} disabled={!canEdit} options={AGENT_PORTFOLIO_RULES.map((rule) => ({ value: rule, label: AGENT_PORTFOLIO_RULE_LABELS[rule].label }))} />
                            )}
                        />
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.p key={carteira} {...hint} className="text-[11px] text-muted-foreground">
                                {AGENT_PORTFOLIO_RULE_LABELS[carteira]?.description}
                            </motion.p>
                        </AnimatePresence>
                    </Field>
                </div>
                {canEdit && (
                    <div className="flex justify-end">
                        <Button type="submit" disabled={save.isPending || !dirty}>
                            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                            Salvar
                        </Button>
                    </div>
                )}
            </form>
        </section>
    )
}
