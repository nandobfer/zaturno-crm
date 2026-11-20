"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Target } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { MoneyInput } from "@/components/crm/money-input"
import { ToggleCard } from "@/components/crm/toggle-card"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { GOAL_METRIC_DESCRIPTION, GOAL_VALUE_TYPE_LABEL, type GoalValueType } from "@/features/goal-types/constants"
import { useGoalTypes } from "@/features/goal-types/hooks/useGoalTypes"
import type { CampaignGoalInput } from "../../schemas"
import { FieldMessage } from "@/components/crm/field"

interface GoalsFieldProps {
    value: CampaignGoalInput[]
    onChange: (value: CampaignGoalInput[]) => void
    disabled?: boolean
    /** Erros por posição na lista de metas. */
    errors?: Array<{ valor?: { message?: string } } | undefined>
}

const INPUT: Record<GoalValueType, { prefix: string; decimals: number; placeholder: string }> = {
    moeda: { prefix: "R$", decimals: 2, placeholder: "150.000,00" },
    percentual: { prefix: "%", decimals: 1, placeholder: "20,0" },
    numero: { prefix: "Nº", decimals: 0, placeholder: "100" },
}

/**
 * Metas da campanha: o usuário liga as metas que valem e informa o valor de cada uma. Os tipos vêm de
 * Configurações › Metas (os padrão e os da empresa); tipo desativado só aparece se já estiver na campanha.
 */
export function GoalsField({ value, onChange, disabled, errors }: GoalsFieldProps) {
    const reduceMotion = useReducedMotion()
    const types = useGoalTypes()
    const chosen = new Map(value.map((meta, index) => [meta.goalTypeId, { meta, index }]))
    const visible = (types.data ?? []).filter((type) => type.ativo || chosen.has(type.id))

    if (types.isLoading) return <Skeleton shape="rect" className="h-28" />
    if (types.isError) return <ErrorState title="Não foi possível carregar os tipos de meta" onRetry={() => void types.refetch()} />
    if (!visible.length) return <EmptyState icon={Target} title="Nenhum tipo de meta ativo" description="Cadastre os tipos de meta em Configurações › Metas." />

    const toggle = (goalTypeId: string, on: boolean) => onChange(on ? [...value, { goalTypeId, valor: 0 }] : value.filter((meta) => meta.goalTypeId !== goalTypeId))
    const setValue = (goalTypeId: string, valor: number) => onChange(value.map((meta) => (meta.goalTypeId === goalTypeId ? { ...meta, valor } : meta)))

    return (
        <div className="space-y-2">
            {visible.map((type) => {
                const current = chosen.get(type.id)
                const input = INPUT[type.tipoValor]
                const description = type.metrica ? GOAL_METRIC_DESCRIPTION[type.metrica] : `${GOAL_VALUE_TYPE_LABEL[type.tipoValor]} · realizado informado na campanha`
                return (
                    <div key={type.id} className="space-y-2">
                        <ToggleCard
                            id={`meta-${type.id}`}
                            checked={Boolean(current)}
                            onCheckedChange={(on) => toggle(type.id, on)}
                            label={type.ativo ? type.nome : `${type.nome} (tipo desativado)`}
                            description={description}
                            disabled={disabled}
                            onLabel="Com meta"
                            offLabel="Sem meta"
                        />
                        <AnimatePresence initial={false}>
                            {current && (
                                <motion.div
                                    key="valor"
                                    initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: "auto" }}
                                    exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
                                    transition={{ duration: 0.2 }}
                                    className="space-y-1 overflow-hidden px-1 pb-1"
                                >
                                    <label htmlFor={`meta-${type.id}-valor`} className="text-xs font-medium text-muted-foreground">
                                        Valor da meta
                                    </label>
                                    <MoneyInput
                                        id={`meta-${type.id}-valor`}
                                        prefix={input.prefix}
                                        decimals={input.decimals}
                                        placeholder={input.placeholder}
                                        value={current.meta.valor}
                                        onChange={(next) => setValue(type.id, type.tipoValor === "percentual" ? Math.min(next, 100) : next)}
                                        disabled={disabled}
                                        aria-invalid={Boolean(errors?.[current.index]?.valor)}
                                    />
                                    <FieldMessage message={errors?.[current.index]?.valor?.message} />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                )
            })}
        </div>
    )
}
