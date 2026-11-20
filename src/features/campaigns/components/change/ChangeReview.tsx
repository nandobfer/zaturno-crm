"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, CheckCircle2, CornerUpLeft, FilePen } from "lucide-react"
import { apiErrorMessage } from "@/lib/api"
import { fadeUp } from "@/components/motion/presets"
import { Button } from "@/components/zaturno/button"
import { FormFooter } from "@/components/crm/form-footer"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { CampaignDetailDto, CampaignPendingChangeDto } from "../../types"
import { useChangeAction } from "../../hooks/useCampaignActions"
import { campaignSubtitle } from "../../utils/campaign-subtitle"
import { CampaignPageHeader } from "../CampaignPageHeader"
import { CampaignHistory } from "../detail/CampaignHistory"
import { ReturnCampaignDialog } from "../review/ReturnCampaignDialog"
import { SelfApprovalDialog } from "../review/SelfApprovalDialog"
import { CampaignSummary } from "../wizard/CampaignSummary"
import { ChangeDiff } from "./ChangeDiff"

/**
 * Aprovação da alteração de campanha em andamento (#293): no topo, "O que mudou" (antes → depois); abaixo,
 * o resumo da campanha como vai ficar. Aprovar e devolver seguem a regra de hoje (quem enviou aprova com a
 * justificativa da autoaprovação); quem enviou também retira a alteração.
 */
export function ChangeReview({ campaign, change }: { campaign: CampaignDetailDto; change: CampaignPendingChangeDto }) {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can, userId } = usePermissions()
    const action = useChangeAction()
    const [returning, setReturning] = useState(false)
    const [selfApproving, setSelfApproving] = useState(false)
    const isSender = Boolean(userId) && change.enviadaPor.id === userId
    const back = () => router.replace(`/${slug}/campanhas/${campaign.id}`)
    // Recusa (ou outra falha) ao aprovar: o motivo fica na tela e a alteração continua pendente.
    const refusal = action.isError && action.variables?.action === "approve" ? apiErrorMessage(action.error, "Não foi possível aprovar a alteração.") : null
    const run = (kind: "approve" | "withdraw" | "return", text?: string) =>
        action.mutate(
            { id: campaign.id, action: kind, versao: change.enviadaEm, ...(kind === "return" ? { observacao: text } : {}), ...(kind === "approve" && text ? { justificativa: text } : {}) },
            {
                onSuccess: () => {
                    setSelfApproving(false)
                    setReturning(false)
                    back()
                },
            },
        )

    return (
        <div className="flex flex-col gap-6">
            <CampaignPageHeader
                title={`${campaign.codigo} · ${campaign.nome}`}
                description={campaignSubtitle(campaign)}
                status={campaign.status}
                pendingChange
                trail={{ label: "Campanha", href: `/${slug}/campanhas/${campaign.id}` }}
            />
            <motion.section variants={fadeUp} initial="hidden" animate="visible" className="rounded-md border bg-card shadow-sm">
                <header className="flex items-start gap-3 border-b px-6 py-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary" aria-hidden>
                        <FilePen className="h-4 w-4" />
                    </span>
                    <div>
                        <h2 className="text-base font-semibold leading-tight">Revisão da alteração</h2>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Enviada por {change.enviadaPor.nome} em {format(new Date(change.enviadaEm), "dd/MM/yyyy 'às' HH:mm")}. Ao aprovar, ela vale imediatamente; até lá, a campanha segue como foi aprovada.
                        </p>
                    </div>
                </header>
                <div className="space-y-6 p-6">
                    <AnimatePresence initial={false}>
                        {refusal && (
                            <motion.p key="refusal" role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="flex items-start gap-2 overflow-hidden rounded-md border border-[color-mix(in_oklab,var(--sp-text-danger)_35%,transparent)] bg-danger p-3 text-sm text-danger">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                                {refusal}
                            </motion.p>
                        )}
                    </AnimatePresence>
                    <section aria-labelledby="change-diff-title" className="space-y-3">
                        <h3 id="change-diff-title" className="text-sm font-semibold">
                            O que mudou
                        </h3>
                        <ChangeDiff lines={change.mudancas} />
                    </section>
                    <CampaignSummary values={change.input} audience={campaign.publicoEstimado} />
                    <CampaignHistory items={campaign.historico} className="border-t pt-6" />
                </div>
            </motion.section>
            <FormFooter>
                {isSender && can("campaigns.approve") && <p className="text-sm text-muted-foreground">Você enviou esta alteração: aprovar pede uma justificativa.</p>}
                <Button iconBefore="chevron-left" onClick={back}>
                    Voltar à campanha
                </Button>
                {isSender && can("campaigns.submit") && (
                    <Button iconBefore="undo-2" disabled={action.isPending} onClick={() => run("withdraw")}>
                        Retirar alteração
                    </Button>
                )}
                {can("campaigns.approve") && (
                    <>
                        <Button iconBefore={CornerUpLeft} disabled={action.isPending} onClick={() => setReturning(true)}>
                            Devolver
                        </Button>
                        <Button appearance="primary" iconBefore={CheckCircle2} isLoading={action.isPending && !returning && !selfApproving} loadingLabel="Aprovando" disabled={action.isPending} onClick={() => (isSender ? setSelfApproving(true) : run("approve"))}>
                            Aprovar alteração
                        </Button>
                    </>
                )}
            </FormFooter>
            <ReturnCampaignDialog
                open={returning}
                onOpenChange={setReturning}
                pending={action.isPending}
                onConfirm={(observacao) => run("return", observacao)}
                title="Devolver alteração"
                description="Explique o que precisa ser ajustado. A campanha não muda e a observação fica no histórico."
            />
            <SelfApprovalDialog
                open={selfApproving}
                onOpenChange={setSelfApproving}
                pending={action.isPending}
                onConfirm={(justificativa) => run("approve", justificativa)}
                question="Você enviou esta alteração, tem certeza que deseja aprová-la?"
                confirmLabel="Aprovar alteração"
            />
        </div>
    )
}
