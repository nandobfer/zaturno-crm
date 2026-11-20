"use client"

import { useMemo } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { FormToggleCard } from "@/components/crm/toggle-card"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { ErrorState } from "@/components/feedback/ErrorState"
import { cn } from "@/lib/utils"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { IMPORTANCE_LABELS, IMPORTANCE_LEVELS } from "../../constants"
import { importanceSettingsSchema, type ImportanceSettingsInput } from "../../schemas"
import { useImportanceSettings, useSaveImportanceSettings } from "../../hooks/useImportanceSettings"
import { IMPORTANCE_TONE } from "../ImportanceBadge"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/**
 * Configurações › Carteira › Importância (issue #87): cortes de Alta e Média (percentual acumulado do
 * faturamento de 12 meses da empresa; padrão 80% e 95%), a tarefa atrasada no topo da Prioridade e a
 * distribuição atual dos clientes. Somente leitura sem `settings.portfolio.importance`.
 */
export function ImportanceSettingsCard() {
    const { can } = usePermissions()
    const canEdit = can("settings.portfolio.importance")
    const settings = useImportanceSettings()
    const save = useSaveImportanceSettings()
    const values = useMemo<ImportanceSettingsInput | undefined>(
        () => (settings.data ? { corteAlta: settings.data.corteAlta, corteMedia: settings.data.corteMedia, atrasadasPrimeiro: settings.data.atrasadasPrimeiro } : undefined),
        [settings.data],
    )
    const form = useForm<ImportanceSettingsInput>({ resolver: zodResolver(importanceSettingsSchema), values, mode: "onChange" })
    const { errors } = form.formState
    const submit = form.handleSubmit((input) => save.mutate(input))
    const state = settings.isLoading ? "loading" : settings.isError || !settings.data ? "error" : "ready"

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="importancia-title">
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state} {...fade}>
                    {state === "loading" && (
                        <div aria-busy="true" aria-label="Carregando a Importância do cliente">
                            <Skeleton shape="rect" height="10rem" />
                        </div>
                    )}
                    {state === "error" && <ErrorState title="Não foi possível carregar a Importância do cliente" onRetry={() => void settings.refetch()} />}
                    {state === "ready" && settings.data && (
                        <form onSubmit={(event) => void submit(event)} noValidate className="space-y-3">
                            <div>
                                <h2 id="importancia-title" className="text-sm font-semibold">
                                    Importância
                                </h2>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    Calculada pelo faturamento dos últimos 12 meses, comparando cada cliente com todos os clientes da empresa. Os maiores clientes, que juntos somam até o corte
                                    de Alta, ficam Alta; os seguintes, até o corte de Média, ficam Média; o restante com faturamento fica Baixa.
                                </p>
                            </div>
                            <div className={FORM_GRID}>
                                <TextField id="importancia-alta" label="Corte de Alta (%)" error={errors.corteAlta?.message} type="number" inputMode="numeric" min={1} max={100} step={1} disabled={!canEdit} {...form.register("corteAlta", { valueAsNumber: true })} />
                                <TextField
                                    id="importancia-media"
                                    label="Corte de Média (%)"
                                    error={errors.corteMedia?.message}
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    max={100}
                                    step={1}
                                    disabled={!canEdit}
                                    {...form.register("corteMedia", { valueAsNumber: true, deps: ["corteAlta"] })}
                                />
                            </div>
                            <FormToggleCard<ImportanceSettingsInput>
                                control={form.control}
                                name="atrasadasPrimeiro"
                                id="importancia-atrasadas"
                                label="Tarefa atrasada no topo da Prioridade"
                                description="Na Minha carteira, a ordem Prioridade mostra primeiro os clientes com tarefa atrasada; depois os em risco e os de maior importância."
                                onLabel="Ligado"
                                offLabel="Desligado"
                                disabled={!canEdit}
                            />
                            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Clientes por importância">
                                {IMPORTANCE_LEVELS.map((level) => (
                                    <div key={level} className="rounded-md border bg-muted/30 px-3 py-2">
                                        <dt className={cn("text-xs font-medium", IMPORTANCE_TONE[level])}>{IMPORTANCE_LABELS[level]}</dt>
                                        <dd className="text-lg font-semibold tabular-nums">
                                            <AnimatedNumber value={settings.data!.distribuicao[level]} />
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                            {canEdit && (
                                <div className="flex justify-end">
                                    <Button type="submit" appearance="primary" isLoading={save.isPending} disabled={!form.formState.isDirty}>
                                        Salvar
                                    </Button>
                                </div>
                            )}
                        </form>
                    )}
                </motion.div>
            </AnimatePresence>
        </section>
    )
}
