"use client"

import { motion, useReducedMotion } from "framer-motion"
import { CalendarClock, CalendarDays, ClipboardList, MessageCircle, Tag, Target, UserRoundCog, Users } from "lucide-react"
import type { CampaignInput } from "../../schemas"
import type { RecipientData } from "../../utils/template-variables"
import type { WizardStepId } from "../../hooks/useCampaignWizard"
import { usePlanWithChannelLimit } from "../../hooks/usePlanWithChannelLimit"
import { StepSection } from "./StepSection"
import { SummaryAllocation } from "./summary/SummaryAllocation"
import { SummaryGoals, SummaryRules } from "./summary/SummaryGoals"
import { SummaryHero } from "./summary/SummaryHero"
import { SummaryMessage } from "./summary/SummaryMessage"
import { SummaryOffer } from "./summary/SummaryOffer"
import { EditStepButton, SummaryItem, summaryContainer } from "./summary/SummaryParts"
import { SummaryPeriod, SummarySchedule } from "./summary/SummarySchedule"
import { SummarySegment } from "./summary/SummarySegment"
import { CampaignStockCoverage } from "@/features/stock/components/CampaignStockCoverage"

interface CampaignSummaryProps {
    values: CampaignInput
    audience: { clientes: number; contatos: number }
    /** "Editar" em cada seção leva à etapa (só no assistente editável). */
    onEdit?: (step: WizardStepId) => void
    /** Cliente do público para a prévia da mensagem. */
    sample?: RecipientData | null
}

/**
 * Resumo da campanha (etapa Confirmar e revisão da aprovação): topo com nome e indicadores
 * animados e seções Regras, Metas, Segmento, Oferta, Mensagem, Período, Agenda de envio e
 * Responsáveis, em cascata.
 */
export function CampaignSummary({ values, audience, onEdit, sample = null }: CampaignSummaryProps) {
    const reduceMotion = useReducedMotion()
    const schedule = usePlanWithChannelLimit({ inicio: values.agenda.inicio, janela: values.agenda.janela, porMinuto: Number(values.agenda.porMinuto), total: audience.contatos, numberId: values.whatsappNumberId ?? null })
    const plan = schedule.plan
    const edit = (step: WizardStepId, label: string) => <EditStepButton label={label} onClick={onEdit ? () => onEdit(step) : undefined} />

    return (
        <motion.div
            aria-label="Resumo da campanha"
            role="region"
            variants={summaryContainer}
            initial={reduceMotion ? false : "hidden"}
            animate="visible"
            className="space-y-6"
        >
            <SummaryItem>
                <SummaryHero nome={values.nome} objetivo={values.objetivo} audience={audience} plan={plan} />
            </SummaryItem>
            <SummaryItem className="border-b pb-6 last:border-0 last:pb-0">
                <StepSection icon={ClipboardList} title="Regras da campanha" action={edit("segmento", "regras")}>
                    <SummaryRules regras={values.regras} />
                </StepSection>
            </SummaryItem>
            <SummaryItem className="border-b pb-6 last:border-0 last:pb-0">
                <StepSection icon={Target} title="Metas" action={edit("segmento", "metas")}>
                    <SummaryGoals metas={values.metas} />
                </StepSection>
            </SummaryItem>
            <SummaryItem className="border-b pb-6 last:border-0 last:pb-0">
                <StepSection icon={Users} title="Segmento" action={edit("segmento", "segmento")}>
                    <SummarySegment segmento={values.segmento} />
                </StepSection>
            </SummaryItem>
            <SummaryItem className="border-b pb-6 last:border-0 last:pb-0">
                <StepSection icon={Tag} title="Oferta" action={edit("oferta", "oferta")}>
                    <SummaryOffer offerId={values.offerId} oferta={values.oferta} segmento={values.segmento.filiais} />
                    {/* Cobertura do estoque (issue #116): Confirmar e revisão da aprovação. */}
                    <div className="mt-4">
                        <CampaignStockCoverage values={values} />
                    </div>
                </StepSection>
            </SummaryItem>
            <SummaryItem className="border-b pb-6 last:border-0 last:pb-0">
                <StepSection icon={MessageCircle} title="Mensagem" action={edit("whatsapp", "mensagem")}>
                    <SummaryMessage values={values} sample={sample} />
                </StepSection>
            </SummaryItem>
            <SummaryItem className="border-b pb-6 last:border-0 last:pb-0">
                <StepSection icon={CalendarDays} title="Período da campanha" action={edit("agenda", "período")}>
                    <SummaryPeriod periodo={values.periodo} />
                </StepSection>
            </SummaryItem>
            <SummaryItem className="border-b pb-6 last:border-0 last:pb-0">
                <StepSection icon={CalendarClock} title="Agenda de envio" action={edit("agenda", "agenda de envio")}>
                    <SummarySchedule agenda={values.agenda} schedule={schedule} total={audience.contatos} periodoFim={values.periodo?.fim} />
                </StepSection>
            </SummaryItem>
            <SummaryItem className="border-b pb-6 last:border-0 last:pb-0">
                <StepSection icon={UserRoundCog} title="Responsáveis pelas respostas" action={edit("agenda", "responsáveis")}>
                    <SummaryAllocation alocacao={values.alocacao} />
                </StepSection>
            </SummaryItem>
        </motion.div>
    )
}
