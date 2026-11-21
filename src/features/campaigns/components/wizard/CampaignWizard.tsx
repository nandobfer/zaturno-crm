"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { FormProvider, useWatch } from "react-hook-form"
import { Button } from "@/components/zaturno/button"
import { FormFooter } from "@/components/crm/form-footer"
import { tabSwap } from "@/components/motion/presets"
import { WizardStepper } from "@/components/wizard/WizardStepper"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { CampaignDetailDto } from "../../types"
import { useAudiencePreview } from "../../hooks/useAudiencePreview"
import { useCampaignLeaveGuard } from "../../hooks/useCampaignLeaveGuard"
import { useCampaignWizard, type WizardStepId } from "../../hooks/useCampaignWizard"
import { useStepScroll } from "../../hooks/useStepScroll"
import { useSubmitChecks } from "../../hooks/useSubmitChecks"
import { campaignSubtitle } from "../../utils/campaign-subtitle"
import { dispatchExpiredReason } from "../../utils/campaign-situation"
import { fieldLocker, wizardEditMode } from "../../utils/campaign-change"
import { useSegmentNames } from "../../hooks/useSegmentNames"
import { campaignHasProducts, campaignProducts } from "../../utils/campaign-products"
import { DispatchActions } from "../actions/DispatchActions"
import { CampaignDetailPanels } from "../detail/CampaignDetailPanels"
import { CampaignDispatchPanel } from "../dispatch/CampaignDispatchPanel"
import { CampaignPageHeader } from "../CampaignPageHeader"
import { AudienceAside } from "./audience/AudienceAside"
import { CampaignLeaveNameField } from "./CampaignLeaveNameField"
import { ConfirmStep } from "./ConfirmStep"
import { OfferStep } from "./OfferStep"
import { ReturnToDraftDialog } from "./ReturnToDraftDialog"
import { ScheduleStep } from "./ScheduleStep"
import { SegmentStep } from "./SegmentStep"
import { SubmitWarningsDialog } from "./SubmitWarningsDialog"
import { WhatsAppStep } from "./WhatsAppStep"
import { WizardFooterActions } from "./WizardFooterActions"
import { WizardNotices } from "./WizardNotices"

interface CampaignWizardProps {
    campaign: CampaignDetailDto | null
    initialOfferId?: string | null
    /** Aberta pelo "Editar" (`?editar=1`): em aprovação e em andamento, a edição só começa por ele (#293). */
    editing?: boolean
}

/**
 * Assistente de 5 etapas (FR-051–FR-058) em página: cabeçalho com voltar, stepper do Smart Desk,
 * card da etapa com o público ao lado e rodapé de ações abaixo. Navegação livre entre as etapas;
 * "Salvar rascunho" em qualquer etapa; submeter exige todas as etapas completas. Em andamento (#293), o
 * "Editar" libera só alguns campos e a alteração vai para aprovação.
 */
export function CampaignWizard({ campaign, initialOfferId, editing = false }: CampaignWizardProps) {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const mode = wizardEditMode(campaign, editing, can)
    const locked = useMemo(() => fieldLocker(mode, campaign?.status), [mode, campaign?.status])
    const readOnly = mode === "leitura"
    const changing = mode === "alteracao"
    const wizard = useCampaignWizard({ campaign, initialOfferId, mode })
    const leave = useCampaignLeaveGuard(wizard, !readOnly)
    const { form, step, stepIndex, steps } = wizard
    const { anchorRef, regionRef, onStepShown } = useStepScroll(stepIndex, wizard.focus)
    const segmento = useWatch({ control: form.control, name: "segmento" })
    const oferta = useWatch({ control: form.control, name: "oferta" })
    const offerId = useWatch({ control: form.control, name: "offerId" })
    const products = campaignProducts(oferta, offerId)
    const segmentLocked = locked("segmento")
    const audienceQuery = useAudiencePreview(segmento, !segmentLocked, products)
    const audience = audienceQuery.data ?? campaign?.publicoEstimado ?? { clientes: 0, contatos: 0 }
    const names = useSegmentNames(segmento)
    const change = changing ? { pendentes: campaign?.disparo.progresso?.pendentes ?? 0, offerChanged: wizard.changes.includes("oferta") } : null
    const { blockers, warnings } = useSubmitChecks({ control: form.control, audience, enabled: !readOnly, issues: wizard.issues, change })
    const [confirmingWarnings, setConfirmingWarnings] = useState(false)
    const submit = () => (warnings.length ? setConfirmingWarnings(true) : wizard.submitForApproval())
    const goToStep = (id: WizardStepId, field?: string) => wizard.goTo(steps.findIndex((item) => item.id === id), field)
    const StepIcon = step.icon
    const canChange = campaign?.modoEdicao === "alteracao" && !editing && can("campaigns.edit") && can("campaigns.submit")

    return (
        <FormProvider {...form}>
            <div className="flex flex-col gap-6">
                <CampaignPageHeader
                    title={campaign ? `${campaign.codigo} · ${campaign.nome}` : "Nova campanha"}
                    description={campaignSubtitle(campaign)}
                    status={campaign?.status}
                    pendingChange={Boolean(campaign?.alteracaoPendente)}
                    actions={
                        campaign && (
                            <div className="flex flex-wrap items-center gap-2">
                                {canChange && (
                                    <Button asChild iconBefore="pencil">
                                        <Link href={`/${slug}/campanhas/${campaign.id}?editar=1`}>Editar</Link>
                                    </Button>
                                )}
                                <DispatchActions id={campaign.id} status={campaign.status} codigo={campaign.codigo} publicada={campaign.disparo.publicada} expiredReason={dispatchExpiredReason(campaign)} />
                            </div>
                        )
                    }
                />

                <WizardNotices campaign={campaign} mode={mode} />

                {campaign && <CampaignDispatchPanel campaign={campaign} />}
                {campaign && <CampaignDetailPanels campaign={campaign} />}

                <div ref={anchorRef} className="scroll-mt-4">
                    <WizardStepper steps={steps} current={stepIndex} maxReachable={wizard.maxReachable} pending={wizard.pending} status={wizard.statuses} onStepClick={wizard.selectStep} aria-label="Etapas da campanha" />
                </div>

                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,63fr)_minmax(0,37fr)]">
                    <section className="min-w-0 rounded-md border bg-card shadow-sm">
                        <header className="flex items-start gap-3 border-b px-6 py-4">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary" aria-hidden>
                                <StepIcon className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                                <p className="text-xs font-medium text-muted-foreground">
                                    Etapa {stepIndex + 1} de {steps.length}
                                </p>
                                <h2 className="text-base font-semibold leading-tight">{step.title}</h2>
                                <p className="mt-0.5 text-sm text-muted-foreground">{step.description}</p>
                            </div>
                        </header>
                        <div ref={regionRef} className="overflow-hidden p-6">
                            <AnimatePresence mode="wait" initial={false}>
                                <motion.div key={step.id} variants={tabSwap} initial="hidden" animate="visible" exit="exit" onAnimationComplete={onStepShown} aria-label={step.title} role="region">
                                    {step.id === "segmento" && (
                                        <SegmentStep readOnly={readOnly} locked={locked} campaignId={wizard.campaignId} preview={audienceQuery.data} names={names} issues={wizard.issuesFor("segmento")} />
                                    )}
                                    {step.id === "oferta" && <OfferStep readOnly={locked("oferta")} issues={wizard.issuesFor("oferta")} />}
                                    {step.id === "whatsapp" && <WhatsAppStep readOnly={locked("template")} sample={audienceQuery.data?.amostra ?? null} issues={wizard.issuesFor("whatsapp")} />}
                                    {step.id === "agenda" && <ScheduleStep readOnly={readOnly} locked={locked} total={audience.contatos} issues={wizard.issuesFor("agenda")} />}
                                    {step.id === "confirmar" && (
                                        <ConfirmStep audience={audience} blockers={blockers} warnings={warnings} onGoTo={readOnly ? undefined : goToStep} sample={audienceQuery.data?.amostra ?? null} />
                                    )}
                                </motion.div>
                            </AnimatePresence>
                        </div>
                    </section>
                    <aside className="lg:sticky lg:top-6">
                        <AudienceAside
                            data={audienceQuery.data ?? (campaign ? { ...campaign.publicoEstimado, exclusoes: campaign.exclusoes } : undefined)}
                            loading={audienceQuery.isLoading && !campaign}
                            fetching={audienceQuery.isFetching}
                            error={audienceQuery.isError}
                            onRetry={() => void audienceQuery.refetch()}
                            products={products}
                            names={names}
                            hasProducts={campaignHasProducts(oferta, offerId)}
                            readOnly={segmentLocked}
                        />
                    </aside>
                </div>

                <FormFooter>
                    <WizardFooterActions wizard={wizard} campaign={campaign} blockers={blockers} onSubmit={submit} />
                </FormFooter>
            </div>
            <UnsavedChangesDialog
                {...leave.dialog}
                saveLabel={changing ? "Enviar alteração para aprovação" : campaign?.status === "aguardando_aprovacao" ? "Salvar alterações e sair" : "Salvar rascunho e sair"}
                saveDisabled={leave.saveDisabled || (changing && (blockers.length > 0 || !wizard.changes.length))}
            >
                {leave.askName ? <CampaignLeaveNameField disabled={leave.dialog.saving} /> : null}
            </UnsavedChangesDialog>
            <ReturnToDraftDialog open={wizard.confirmingReturnToDraft} onOpenChange={wizard.setConfirmingReturnToDraft} onConfirm={wizard.confirmReturnToDraft} />
            <SubmitWarningsDialog
                open={confirmingWarnings}
                onOpenChange={setConfirmingWarnings}
                warnings={warnings}
                onConfirm={() => {
                    setConfirmingWarnings(false)
                    wizard.submitForApproval()
                }}
            />
        </FormProvider>
    )
}
