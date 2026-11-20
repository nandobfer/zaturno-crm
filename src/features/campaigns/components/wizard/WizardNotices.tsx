"use client"

import Link from "next/link"
import { format } from "date-fns"
import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, FilePen, Info, Lock } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { CampaignDetailDto } from "../../types"
import { PENDING_CHANGE_NOTICE, type CampaignEditMode } from "../../utils/lifecycle"

const notice = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 } } as const
const BOX = "flex items-start gap-2 overflow-hidden rounded-md border p-3 text-sm"
const WARNING = "border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning text-warning"
const INFO = "border-[color-mix(in_oklab,var(--sp-text-information)_35%,transparent)] bg-information text-information"

/** Endereço da revisão da alteração pendente (#293). */
export const changeReviewHref = (slug: string, id: string) => `/${slug}/campanhas/${id}?alteracao=revisar`

/**
 * Avisos acima do assistente: somente leitura (com o motivo), campanha agendada, alteração aguardando
 * aprovação (com o atalho para a revisão) e as edições com regra própria do #293 (em aprovação e em andamento).
 */
export function WizardNotices({ campaign, mode }: { campaign: CampaignDetailDto | null; mode: CampaignEditMode }) {
    const slug = useCompanySlug()
    const { can, userId } = usePermissions()
    const pending = campaign?.alteracaoPendente ?? null
    const canReview = Boolean(pending) && (can("campaigns.approve") || pending?.enviadaPor.id === userId)
    const changeable = campaign?.modoEdicao === "alteracao" && can("campaigns.edit") && can("campaigns.submit")
    const readOnlyText = changeable ? "Os dados aparecem somente para leitura. Para ajustar a campanha, use Editar: a alteração passa por aprovação." : `${campaign?.motivoBloqueioEdicao ?? "Você não tem permissão para editar campanhas."} Os dados aparecem somente para leitura.`
    const items = [
        mode === "leitura" && pending && campaign ? (
            <motion.div key="pending" {...notice} role="status" className={`${BOX} ${INFO} flex-wrap justify-between`}>
                <span className="flex items-start gap-2">
                    <FilePen className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>
                        {PENDING_CHANGE_NOTICE} Enviada por {pending.enviadaPor.nome} em {format(new Date(pending.enviadaEm), "dd/MM/yyyy")}. Até ser aprovada, a campanha segue como foi aprovada.
                    </span>
                </span>
                {canReview && (
                    <Button asChild size="sm" appearance="primary" iconBefore="shield-check">
                        <Link href={changeReviewHref(slug, campaign.id)}>Revisar alteração</Link>
                    </Button>
                )}
            </motion.div>
        ) : null,
        mode === "leitura" && !pending ? (
            <motion.p key="readonly" {...notice} role="status" className={`${BOX} bg-muted/40 text-muted-foreground`}>
                <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {readOnlyText}
            </motion.p>
        ) : null,
        mode === "completo" && campaign?.status === "agendada" ? (
            <motion.p key="agendada" {...notice} className={`${BOX} ${WARNING}`}>
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                Esta campanha já foi aprovada e está agendada. Salvar alterações cancela o agendamento, a devolve para Rascunho e exige nova aprovação.
            </motion.p>
        ) : null,
        mode === "completo" && campaign?.status === "aguardando_aprovacao" ? (
            <motion.p key="awaiting" {...notice} className={`${BOX} ${INFO}`}>
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                A campanha continua aguardando aprovação. Salvar exige as mesmas pendências de &quot;Antes de submeter&quot; e o histórico registra a alteração.
            </motion.p>
        ) : null,
        mode === "alteracao" ? (
            <motion.p key="change" {...notice} className={`${BOX} ${INFO}`}>
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                Você está alterando uma campanha em andamento. Só os campos liberados mudam, e a alteração só vale depois de aprovada: até lá, a campanha segue como foi aprovada.
            </motion.p>
        ) : null,
    ].filter(Boolean)
    if (!items.length) return null
    return (
        <div className="flex flex-col gap-3">
            <AnimatePresence initial={false}>{items}</AnimatePresence>
        </div>
    )
}
