"use client"

import { Controller, useFormContext, useWatch } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { DatePicker } from "@/components/crm/date-picker"
import { DateRangeCalendar } from "@/components/crm/date-range-calendar"
import { Label } from "@/components/zaturno/field"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { OptionTabs } from "@/components/crm/option-tabs"
import { FORM_GRID } from "@/components/crm/form-grid"
import { FormToggleCard } from "@/components/crm/toggle-card"
import { cn } from "@/lib/utils"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import { BranchSelector } from "@/features/campaigns/components/wizard/BranchSelector"
import type { OfferHeaderData } from "../../schemas"
import { FieldMessage } from "@/components/crm/field"

const VIGENCIA_MODES = [
    { value: "periodo", label: "Período definido" },
    { value: "indeterminada", label: "Indeterminada" },
] as const

const swap = { initial: { opacity: 0, y: -4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: 4 }, transition: { duration: 0.15 } } as const

export const ACTIVE_DESCRIPTION = "Desligada, a oferta sai das cotações e não pode ser usada em campanhas, mesmo dentro da vigência."

/**
 * Cabeçalho da oferta (mesmo schema Zod da API): nome, vigência (período no calendário de intervalo
 * ou indeterminada, só com o início), filiais, descrição e ativa. Usado na tela de ofertas e no
 * "Nova oferta" da tela do produto. A página da oferta passa `showActive={false}`: lá "Oferta
 * ativa" fica só no painel lateral (#78).
 */
export function OfferHeaderFields({ disabled, idPrefix = "offer", showActive = true }: { disabled?: boolean; idPrefix?: string; showActive?: boolean }) {
    const {
        register,
        control,
        setValue,
        formState: { errors, submitCount },
    } = useFormContext<OfferHeaderData>()
    const branches = useCompanyBranches("offers")
    const vigencia = useWatch({ control, name: "vigencia" })
    const filiais = useWatch({ control, name: "filiais" })
    const indeterminada = Boolean(vigencia?.indeterminada)
    const validate = { shouldDirty: true, shouldValidate: submitCount > 0 }
    const vigenciaError = errors.vigencia?.inicio?.message ?? errors.vigencia?.fim?.message ?? errors.vigencia?.message
    // Lista vazia: o próprio BranchSelector já avisa "Escolha ao menos uma filial." — sem repetir aqui.
    const filiaisError = Array.isArray(filiais) && filiais.length === 0 ? undefined : (errors.filiais as { message?: string } | undefined)?.message

    return (
        <div className={FORM_GRID}>
            <TextField id={`${idPrefix}-nome`} label="Nome da oferta" isRequired {...register("nome")} disabled={disabled} placeholder="Ex.: Mês do Caminhoneiro" error={errors.nome?.message} className="sm:col-span-2" />
            <div className="space-y-1.5 sm:col-span-2">
                <Label id={`${idPrefix}-vigencia-label`} isRequired>
                    Vigência
                </Label>
                {/* Seletor do modo e campo de data na mesma linha, com a mesma altura do seletor de filiais. */}
                <div className={FORM_GRID} data-testid={`${idPrefix}-vigencia-row`}>
                    <OptionTabs
                        options={VIGENCIA_MODES}
                        value={indeterminada ? "indeterminada" : "periodo"}
                        onChange={(mode) => setValue("vigencia.indeterminada", mode === "indeterminada", validate)}
                        aria-labelledby={`${idPrefix}-vigencia-label`}
                        disabled={disabled}
                        size="md"
                    />
                    <AnimatePresence mode="wait" initial={false}>
                        {indeterminada ? (
                            <motion.div key="indeterminada" {...swap}>
                                <Controller
                                    control={control}
                                    name="vigencia.inicio"
                                    render={({ field }) => (
                                        <DatePicker id={`${idPrefix}-inicio`} aria-invalid={Boolean(vigenciaError)} value={field.value} onChange={field.onChange} inputDisabled={disabled} placeholder="A partir de" className="h-11" />
                                    )}
                                />
                            </motion.div>
                        ) : (
                            <motion.div key="periodo" {...swap}>
                                <DateRangeCalendar
                                    aria-invalid={Boolean(vigenciaError)}
                                    value={{ startDate: vigencia?.inicio ?? "", endDate: vigencia?.fim ?? "" }}
                                    onChange={(range) => {
                                        setValue("vigencia.inicio", range.startDate, validate)
                                        setValue("vigencia.fim", range.endDate, validate)
                                    }}
                                    placeholder="Selecionar período"
                                    className={cn("h-11", disabled && "pointer-events-none opacity-50")}
                                />
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
                <AnimatePresence initial={false}>
                    {indeterminada && (
                        <motion.p key="dica" {...swap} className="text-xs text-muted-foreground">
                            A oferta vale a partir dessa data, sem data de término. Para encerrá-la, desative a oferta.
                        </motion.p>
                    )}
                </AnimatePresence>
                <FieldMessage message={vigenciaError} />
            </div>
            <div className="space-y-1.5 sm:col-span-2" data-invalid={filiaisError ? "true" : undefined}>
                <Label isRequired>Filiais</Label>
                <Controller
                    control={control}
                    name="filiais"
                    render={({ field }) => (
                        <BranchSelector
                            value={field.value}
                            onChange={field.onChange}
                            branches={branches.data}
                            loading={branches.isLoading}
                            disabled={disabled}
                            label="Filiais da oferta"
                            emptyWarning="Escolha ao menos uma filial."
                        />
                    )}
                />
                <FieldMessage message={filiaisError} />
            </div>
            <TextArea id={`${idPrefix}-descricao`} label="Descrição" rows={2} {...register("descricao")} disabled={disabled} placeholder="Condição comercial, público, observações internas" error={errors.descricao?.message} className="sm:col-span-2" />
            {showActive && (
                <div className="sm:col-span-2">
                    <FormToggleCard
                        name="ativa"
                        control={control}
                        id={`${idPrefix}-ativa`}
                        label="Oferta ativa"
                        onLabel="Ativa"
                        offLabel="Inativa"
                        description={ACTIVE_DESCRIPTION}
                        disabled={disabled}
                    />
                </div>
            )}
        </div>
    )
}
