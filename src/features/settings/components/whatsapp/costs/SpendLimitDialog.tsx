"use client"

import { useEffect, useRef } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Gauge } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Modal, ModalClose } from "@/components/zaturno/modal"
import { Field } from "@/components/crm/field"
import { MoneyInput } from "@/components/crm/money-input"
import { OptionTabs } from "@/components/crm/option-tabs"
import { apiErrorMessage } from "@/lib/api"
import { ABOVE_CONSUMPTION_NOTICE, SPEND_ACTIONS, SPEND_ACTION_DESCRIPTIONS, SPEND_ACTION_LABELS, type SpendAction } from "@/features/whatsapp/costs/constants"
import { useSaveSpendLimit } from "@/features/whatsapp/costs/hooks/useWhatsAppCosts"
import { spendLimitConsequence } from "@/features/whatsapp/costs/limit-consequence"
import { spendLimitInputSchema, type SpendLimitInput } from "@/features/whatsapp/costs/schemas"
import type { SpendOverviewDto } from "@/features/whatsapp/costs/types"

interface SpendLimitDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    overview: SpendOverviewDto
    /** Número escolhido no filtro: libera o escopo Número. */
    numero: { id: string; titulo: string } | null
    /** Consumo do número escolhido no ciclo (para o aviso do valor já ultrapassado). */
    numeroConsumo: number
}

function defaultsFor(overview: SpendOverviewDto, escopo: SpendLimitInput["escopo"], numeroId: string | null): SpendLimitInput {
    if (escopo === "numero" && numeroId) {
        const current = overview.numeros.find((item) => item.numeroId === numeroId)
        return { escopo, numeroId, limite: current?.limites.numero ?? null, aoAtingir: current?.aoAtingir ?? "so_avisar" }
    }
    return { escopo: "empresa", limite: overview.empresa.limites.empresa, aoAtingir: overview.empresa.aoAtingir }
}

/**
 * "Definir limite mensal" (ZC-45): escopo Empresa (total) e, com um número escolhido no filtro, Número; valor em R$
 * (vazio = sem limite) e o que acontece ao atingir, por limite (R2). Mesmo schema da API.
 */
export function SpendLimitDialog({ open, onOpenChange, overview, numero, numeroConsumo }: SpendLimitDialogProps) {
    const save = useSaveSpendLimit()
    const form = useForm<SpendLimitInput>({ resolver: zodResolver(spendLimitInputSchema), defaultValues: defaultsFor(overview, "empresa", null), mode: "onChange" })
    const escopo = useWatch({ control: form.control, name: "escopo" })
    const limite = useWatch({ control: form.control, name: "limite" })
    const aoAtingir = useWatch({ control: form.control, name: "aoAtingir" })
    const consumo = escopo === "numero" ? numeroConsumo : overview.empresa.consumo
    const above = limite !== null && limite !== undefined && Math.round(consumo * 100) >= Math.round(limite * 100)
    const consequence = spendLimitConsequence(escopo, limite, aoAtingir ?? "so_avisar", consumo)

    // Reinicia só ao abrir: o `overview` é refeito (tempo real, foco, consumo novo) e não pode apagar o que se digita.
    const overviewRef = useRef(overview)
    useEffect(() => {
        overviewRef.current = overview
    }, [overview])
    useEffect(() => {
        if (open) form.reset(defaultsFor(overviewRef.current, "empresa", null))
    }, [open, form])

    const submit = form.handleSubmit(async (input) => {
        try {
            await save.mutateAsync(input)
            toast.success(input.limite === null ? "Limite mensal removido" : "Limite mensal salvo")
            onOpenChange(false)
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível salvar o limite"))
        }
    })

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title="Definir limite mensal"
            icon={Gauge}
            description="O ciclo é o mês do plano da empresa. Em cada nível vale o menor limite (plano, empresa e número)."
            footer={
                <>
                    <ModalClose>
                        <Button type="button">Cancelar</Button>
                    </ModalClose>
                    <Button type="button" appearance="primary" isLoading={save.isPending} onClick={() => void submit()}>
                        Salvar limite
                    </Button>
                </>
            }
        >
            <form className="flex flex-col gap-4 pb-2" onSubmit={(event) => void submit(event)} noValidate>
                <Controller
                    control={form.control}
                    name="escopo"
                    render={({ field }) => (
                        <OptionTabs<SpendLimitInput["escopo"]>
                            aria-label="Escopo do limite"
                            options={[
                                { value: "empresa", label: "Empresa (total)" },
                                { value: "numero", label: numero ? `Número ${numero.titulo}` : "Número", disabled: !numero, title: numero ? undefined : "Escolha um número no filtro para definir o limite dele" },
                            ]}
                            value={field.value}
                            onChange={(value) => form.reset(defaultsFor(overview, value, numero?.id ?? null))}
                            className="w-full"
                        />
                    )}
                />
                <Field id="limite-mensal-valor" label="Limite mensal (R$)" error={form.formState.errors.limite?.message} className="w-full space-y-1.5">
                    <Controller control={form.control} name="limite" render={({ field }) => <MoneyInput id="limite-mensal-valor" allowEmpty value={field.value} onChange={field.onChange} />} />
                </Field>
                <p className="-mt-2 text-xs text-muted-foreground">Vazio = sem limite neste nível (continua valendo o do plano, se houver).</p>
                <AnimatePresence initial={false}>
                    {above && (
                        <motion.p key="acima" role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="text-sm font-medium text-warning">
                            {ABOVE_CONSUMPTION_NOTICE}
                        </motion.p>
                    )}
                    {consequence && (
                        <motion.p key="consequencia" role="alert" data-testid="spend-limit-consequence" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="text-sm font-medium text-danger">
                            {consequence}
                        </motion.p>
                    )}
                </AnimatePresence>
                <div className="space-y-1.5">
                    <p className="text-xs font-semibold" id="limite-ao-atingir">
                        Ao atingir o limite
                    </p>
                    <Controller
                        control={form.control}
                        name="aoAtingir"
                        render={({ field }) => (
                            <OptionTabs<SpendAction> aria-labelledby="limite-ao-atingir" options={SPEND_ACTIONS.map((value) => ({ value, label: SPEND_ACTION_LABELS[value] }))} value={field.value} onChange={field.onChange} className="w-full flex-wrap" />
                        )}
                    />
                    <p className="text-xs text-muted-foreground">{SPEND_ACTION_DESCRIPTIONS[aoAtingir ?? "so_avisar"]}</p>
                    <p className="text-xs text-muted-foreground">O limite do plano, quando atingido, sempre bloqueia todos os envios.</p>
                </div>
            </form>
        </Modal>
    )
}
