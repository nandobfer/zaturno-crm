"use client"

import type { ReactNode } from "react"
import { motion } from "framer-motion"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Gauge, Tags } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Switch } from "@/components/zaturno/switch"
import { TextField } from "@/components/zaturno/text-field"
import { ErrorState } from "@/components/feedback/ErrorState"
import { easeOut } from "@/components/motion/presets"
import { apiErrorMessage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { PURCHASE_PROFILE_LIMITS, PURCHASE_TAG_LABELS, type PurchaseProfile, type PurchaseTag } from "../../constants"
import { purchaseProfileSchema } from "../../schemas"
import { usePurchaseProfileSettings, useUpdatePurchaseProfile } from "../../hooks/usePurchaseProfileSettings"
import { PurchaseTags } from "../PurchaseTags"

/** Caixa de número com a unidade dentro (mesma largura em todas as linhas, para alinhar; sem as setinhas, que cobririam a unidade). */
const NUMBER_BOX = "w-28 shrink-0"
const NO_SPIN = "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"

/** Linha da lista: à esquerda o botão (ou o ícone), no meio o selo e a explicação, à direita o número. Desligada, fica apagada. */
function Row({ lead, title, description, off = false, muted = false, children }: { lead: ReactNode; title: ReactNode; description: ReactNode; off?: boolean; muted?: boolean; children?: ReactNode }) {
    return (
        <li className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5", muted && "bg-muted/40")}>
            <div className="flex w-11 shrink-0 justify-center">{lead}</div>
            <motion.div animate={{ opacity: off ? 0.5 : 1 }} transition={easeOut} className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="min-w-0">
                    {title}
                    <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
                </div>
                {children}
            </motion.div>
        </li>
    )
}

/** Número digitado ou, enquanto a caixa estiver vazia/inválida, "N" (o texto acompanha a digitação). */
const shown = (value: number | undefined) => (Number.isFinite(value) ? String(value) : "N")
const withTolerance = (dias: number | undefined, pct: number | undefined) => (Number.isFinite(dias) && Number.isFinite(pct) ? String(Math.round(dias! * (1 + pct! / 100))) : "N")

/**
 * "Perfil de compra" na aba "Ficha do cliente": liga/desliga cada tag e ajusta os limites (dias e a tolerância
 * do ritmo, em %). Vale para a empresa toda. Editar com `settings.clientprofile.manage`; só ver com `.view`.
 */
export function PurchaseProfileCard({ canManage }: { canManage: boolean }) {
    const { data, isLoading, isError, error, refetch } = usePurchaseProfileSettings()
    const update = useUpdatePurchaseProfile()
    const form = useForm<PurchaseProfile>({ resolver: zodResolver(purchaseProfileSchema), values: data?.empresa, mode: "onChange" })
    const { control, register } = form
    // Lidos na renderização (o formState é um proxy que só acompanha o que foi lido): senão o `||` do botão pula o isValid.
    const { errors, isDirty, isValid } = form.formState
    const [frequente, esfriando, novo, frequenteDiasValue, novoDiasValue, tolerancia] = useWatch({
        control,
        name: ["compraFrequente.ativo", "esfriando.ativo", "novoCliente.ativo", "compraFrequente.dias", "novoCliente.dias", "toleranciaPct"],
    })

    if (isLoading)
        return (
            <div aria-busy="true">
                <Skeleton shape="rect" height="14rem" />
            </div>
        )
    if (isError || !data) {
        return (
            <div className="rounded-md border bg-card">
                <ErrorState title="Não foi possível carregar o perfil de compra" description={apiErrorMessage(error, "Tente novamente em instantes.")} onRetry={() => void refetch()} />
            </div>
        )
    }

    const submit = form.handleSubmit(async (input) => {
        try {
            await update.mutateAsync(input)
            toast.success("Perfil de compra salvo.")
        } catch (err) {
            toast.error(apiErrorMessage(err, "Não foi possível salvar o perfil de compra."))
        }
    })
    const switchFor = (name: "compraFrequente.ativo" | "esfriando.ativo" | "novoCliente.ativo", tag: PurchaseTag) => (
        <Controller
            control={control}
            name={name}
            render={({ field }) => <Switch label={`Usar a tag "${PURCHASE_TAG_LABELS[tag]}"`} isLabelHidden checked={field.value} onCheckedChange={field.onChange} disabled={!canManage} />}
        />
    )
    const days = { valueAsNumber: true } as const
    const { frequenteDias, toleranciaPct, novoDias } = PURCHASE_PROFILE_LIMITS

    return (
        <section className="space-y-3 rounded-md border bg-card p-4" aria-labelledby="perfil-compra-title">
            <div>
                <h2 id="perfil-compra-title" className="flex items-center gap-1.5 text-sm font-semibold">
                    <Tags className="h-4 w-4 text-primary" aria-hidden />
                    Perfil de compra
                </h2>
                <p className="text-xs text-muted-foreground">Tags automáticas pelo ritmo de compra do cliente (frequência média de compra). Aparecem na ficha, na lista e no funil.</p>
            </div>
            <form onSubmit={(event) => void submit(event)} noValidate className="space-y-3">
                <ul className="divide-y overflow-hidden rounded-md border">
                    <Row
                        lead={switchFor("compraFrequente.ativo", "compra_frequente")}
                        title={<PurchaseTags tags={["compra_frequente"]} />}
                        description={
                            <>
                                Compra a cada até <b className="font-medium text-foreground">{shown(frequenteDiasValue)} dias</b> e comprou nos últimos{" "}
                                <b className="font-medium text-foreground">{withTolerance(frequenteDiasValue, tolerancia)} dias</b> ({shown(frequenteDiasValue)} + {shown(tolerancia)}%).
                            </>
                        }
                        off={!frequente}
                    >
                        <TextField id="perfil-frequente" label="Compra frequente: até quantos dias" isLabelHidden suffix="dias" error={errors.compraFrequente?.dias?.message} className={NUMBER_BOX} inputClassName={NO_SPIN} type="number" inputMode="numeric" min={frequenteDias.min} max={frequenteDias.max} step={1} disabled={!canManage || !frequente} {...register("compraFrequente.dias", days)} />
                    </Row>
                    <Row
                        lead={switchFor("esfriando.ativo", "esfriando")}
                        title={<PurchaseTags tags={["esfriando"]} />}
                        description={
                            <>
                                Ainda ativo, mas passou do próprio ritmo <b className="font-medium text-foreground">+ {shown(tolerancia)}%</b> sem comprar. Ex.: quem compra a cada 20 dias esfria depois de{" "}
                                {withTolerance(20, tolerancia)}.
                            </>
                        }
                        off={!esfriando}
                    />
                    <Row
                        lead={switchFor("novoCliente.ativo", "novo_cliente")}
                        title={<PurchaseTags tags={["novo_cliente"]} />}
                        description={
                            <>
                                Primeira compra há até <b className="font-medium text-foreground">{shown(novoDiasValue)} dias</b>.
                            </>
                        }
                        off={!novo}
                    >
                        <TextField id="perfil-novo" label="Novo cliente: até quantos dias" isLabelHidden suffix="dias" error={errors.novoCliente?.dias?.message} className={NUMBER_BOX} inputClassName={NO_SPIN} type="number" inputMode="numeric" min={novoDias.min} max={novoDias.max} step={1} disabled={!canManage || !novo} {...register("novoCliente.dias", days)} />
                    </Row>
                    <Row
                        muted
                        lead={<Gauge className="h-4 w-4 text-muted-foreground" aria-hidden />}
                        title={<p className="text-sm font-medium">Ritmo · tolerância</p>}
                        description="Quanto além do próprio ritmo o cliente ainda conta como “no ritmo”. Vale para Compra frequente e Esfriando."
                        off={!frequente && !esfriando}
                    >
                        <TextField id="perfil-tolerancia" label="Tolerância do ritmo (%)" isLabelHidden suffix="%" error={errors.toleranciaPct?.message} className={NUMBER_BOX} inputClassName={NO_SPIN} type="number" inputMode="numeric" min={toleranciaPct.min} max={toleranciaPct.max} step={5} disabled={!canManage || (!frequente && !esfriando)} {...register("toleranciaPct", days)} />
                    </Row>
                </ul>
                {canManage && (
                    <div className="flex flex-wrap justify-end gap-2">
                        {JSON.stringify(data.empresa) !== JSON.stringify(data.padrao) && (
                            <Button size="sm" appearance="subtle" disabled={update.isPending} onClick={() => form.reset(data.padrao, { keepDefaultValues: true })}>
                                Voltar ao padrão (30 dias · 50% · 90 dias)
                            </Button>
                        )}
                        <Button type="submit" size="sm" appearance="primary" isLoading={update.isPending} disabled={!isDirty || !isValid}>
                            Salvar
                        </Button>
                    </div>
                )}
            </form>
        </section>
    )
}
