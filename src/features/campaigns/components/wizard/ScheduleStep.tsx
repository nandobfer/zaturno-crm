"use client"

import { useState } from "react"
import { Controller, useFormContext, useWatch } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, CalendarClock, CalendarDays, CalendarRange, Gauge, UserRoundCog } from "lucide-react"
import { toast } from "sonner"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { DateRangeCalendar } from "@/components/crm/date-range-calendar"
import { Slider } from "@/components/crm/slider"
import { DEFAULT_RATE, DEFAULT_WINDOW, MAX_RATE, MIN_RATE } from "../../constants"
import type { CampaignData, CampaignInput } from "../../schemas"
import { fromDateParam, toDateParam } from "../../hooks/useSchedulePreview"
import { usePlanWithChannelLimit } from "../../hooks/usePlanWithChannelLimit"
import { dispatchEndsAfterPeriod } from "../../utils/campaign-situation"
import { AllocationField } from "./AllocationField"
import { ReservationField } from "./ReservationField"
import { PeriodEndField } from "./schedule/PeriodEndField"
import { ScheduleWindowField } from "./schedule/ScheduleWindowField"
import { SchedulePlanView } from "./SchedulePlanView"
import { StepSection } from "./StepSection"
import { FieldMessage } from "@/components/crm/field"
import { issueFor, type WizardIssue } from "../../utils/wizard-issues"

interface ScheduleStepProps {
    readOnly: boolean
    /** Trava por campo (alteração de campanha em andamento, #293); sem ela, vale `readOnly` para todos. */
    locked?: (field: string) => boolean
    total: number
    /** Pendências da etapa (marcadas depois que a pessoa sai dela). */
    issues?: readonly WizardIssue[]
}

const RATE_MARKS = [2, 5, 10, 15, 20].map((value) => ({ value }))

type AgendaErrors = { inicio?: { message?: string }; porMinuto?: { message?: string }; janela?: { de?: { message?: string }; ate?: { message?: string } } }

type PeriodErrors = { inicio?: { message?: string }; fim?: { message?: string }; message?: string }

/**
 * Etapa 4: período da campanha (quando ela vale: atendimento, negociação e metas) e, separada, a agenda
 * de envio das mensagens — início e janela diária dentro do período, velocidade, plano e responsáveis.
 */
export function ScheduleStep({ readOnly, locked, total, issues = [] }: ScheduleStepProps) {
    const { control, setValue, formState } = useFormContext<CampaignInput, unknown, CampaignData>()
    const isLocked = locked ?? (() => readOnly)
    const startLocked = isLocked("agenda.inicio")
    const windowLocked = isLocked("agenda.janela")
    const agenda = useWatch({ control, name: "agenda" })
    const periodo = useWatch({ control, name: "periodo" })
    const numberId = useWatch({ control, name: "whatsappNumberId" })
    const alocacaoModo = useWatch({ control, name: "alocacao.modo" })
    const [open, setOpen] = useState(false)
    const janela = agenda?.janela ?? DEFAULT_WINDOW
    const porMinuto = Number(agenda?.porMinuto ?? DEFAULT_RATE)
    const { plan, hasDate, limit } = usePlanWithChannelLimit({ inicio: agenda?.inicio, janela, porMinuto, total, numberId: numberId ?? null })
    const errors = formState.errors.agenda as AgendaErrors | undefined
    const periodErrors = formState.errors.periodo as PeriodErrors | undefined
    const seconds = 60 / Math.max(1, porMinuto)
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const endsAfter = dispatchEndsAfterPeriod(periodo?.fim, plan?.terminoPrevisto)
    const periodError = periodErrors?.inicio?.message ?? periodErrors?.fim?.message ?? periodErrors?.message ?? issueFor(issues, "periodo")
    const startError = errors?.inicio?.message ?? issueFor(issues, "agenda.inicio")

    const changePeriod = (next: { startDate: string; endDate: string }) => {
        const opts = { shouldDirty: true, shouldValidate: true } as const
        setValue("periodo", { inicio: next.startDate || null, fim: next.endDate || null }, opts)
        // Início dos envios fora do novo período é limpo: a janela de disparo fica dentro do período.
        const start = toDateParam(agenda?.inicio)
        if (start && next.startDate && next.endDate && (start < next.startDate || start > next.endDate)) {
            setValue("agenda.inicio", null, opts)
            toast.info("O início dos envios ficou fora do período e foi limpo: escolha uma nova data.")
        }
    }

    return (
        <div className="space-y-6">
            <StepSection icon={CalendarDays} title="Período da campanha" description="Quando a campanha vale: atendimento, negociação e apuração das metas. Ela se encerra na data fim.">
                <div data-field="periodo" className="space-y-1.5">
                    {isLocked("periodo.inicio") && !isLocked("periodo.fim") ? (
                        // Campanha em andamento (#293): só a data fim muda, a partir de hoje.
                        <PeriodEndField inicio={periodo?.inicio ?? null} fim={periodo?.fim ?? null} invalid={Boolean(periodError)} onChange={(fim) => setValue("periodo", { inicio: periodo?.inicio ?? null, fim }, { shouldDirty: true, shouldValidate: true })} />
                    ) : (
                        <DateRangeCalendar
                            id="campaign-periodo"
                            value={{ startDate: periodo?.inicio ?? "", endDate: periodo?.fim ?? "" }}
                            onChange={changePeriod}
                            placeholder="Escolha a data início e a data fim"
                            minDate={today}
                            disabled={isLocked("periodo")}
                            aria-invalid={Boolean(periodError)}
                        />
                    )}
                    <FieldMessage message={periodError} />
                </div>
            </StepSection>

            <StepSection icon={CalendarClock} title="Agenda de envio: início e janela diária" description="Data do primeiro envio (dentro do período) e o horário em que as mensagens saem a cada dia útil.">
                <div data-field="agenda.inicio">
                <ScheduleWindowField
                    value={{ data: toDateParam(agenda?.inicio), de: janela.de, ate: janela.ate }}
                    open={open && !windowLocked}
                    onOpenChange={setOpen}
                    disabled={windowLocked}
                    dateLocked={startLocked}
                    periodo={periodo}
                    errors={{ data: startError, de: errors?.janela?.de?.message, ate: errors?.janela?.ate?.message }}
                    onChange={(next) => {
                        const opts = { shouldDirty: true, shouldValidate: true } as const
                        setValue("agenda.inicio", fromDateParam(next.data), opts)
                        setValue("agenda.janela", { de: next.de, ate: next.ate }, opts)
                    }}
                />
                </div>
            </StepSection>

            <StepSection
                icon={Gauge}
                title="Velocidade"
                description={`1 mensagem a cada ${seconds.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s.`}
                action={
                    <span className="text-lg font-semibold tabular-nums text-primary" data-testid="rate-value">
                        <AnimatedNumber value={porMinuto} />
                        <span className="ml-0.5 text-sm font-normal text-muted-foreground">/min</span>
                    </span>
                }
            >
                <Controller
                    control={control}
                    name="agenda.porMinuto"
                    render={({ field }) => (
                        <Slider
                            id="agenda-rate"
                            aria-label="Mensagens por minuto"
                            min={MIN_RATE}
                            max={MAX_RATE}
                            value={Number(field.value ?? DEFAULT_RATE)}
                            onChange={field.onChange}
                            onBlur={field.onBlur}
                            disabled={isLocked("agenda.porMinuto")}
                            marks={RATE_MARKS}
                            formatValue={(value) => `${value} mensagens por minuto`}
                        />
                    )}
                />
                <FieldMessage message={errors?.porMinuto?.message} />
            </StepSection>

            <StepSection icon={CalendarRange} title="Plano de envio" description="Calculado com a janela, a velocidade e o limite de 24 h do número de envio na Meta.">
                <AnimatePresence initial={false}>
                    {endsAfter && (
                        <motion.p
                            key="ends-after"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            role="alert"
                            className="flex items-start gap-2 overflow-hidden rounded-md border border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning p-2.5 text-xs text-warning"
                        >
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> A previsão de término dos envios passa da data fim da campanha. Aumente a velocidade, antecipe o início ou estenda o período.
                        </motion.p>
                    )}
                </AnimatePresence>
                <SchedulePlanView plan={plan} hasDate={hasDate} limit={limit} total={total} porMinuto={porMinuto} onChooseDate={startLocked ? undefined : () => setOpen(true)} />
            </StepSection>

            <StepSection icon={UserRoundCog} title="Responsáveis pelas respostas">
                <div className="space-y-4">
                    <AllocationField readOnly={isLocked("alocacao.modo")} />
                    {/* Agente Atendente (ZC-90): a conversa não é reservada, o tempo não se aplica. */}
                    <AnimatePresence initial={false}>
                        {alocacaoModo !== "agente" && (
                            <motion.div key="reserva" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }}>
                                <ReservationField readOnly={isLocked("alocacao.reservaHoras")} />
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </StepSection>
        </div>
    )
}
