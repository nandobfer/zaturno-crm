"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Eye, Pencil, Undo2 } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { IconAction } from "@/components/crm/icon-action"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { CHANGE_STATUSES, EDITABLE_STATUSES } from "../../constants"
import { changeReviewHref } from "../wizard/WizardNotices"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCampaignAction } from "../../hooks/useCampaignActions"
import type { CampaignListItemDto } from "../../types"

const stop = (event: { stopPropagation: () => void }) => event.stopPropagation()

function contextLine(campaign: CampaignListItemDto, isSubmitter: boolean): string {
    if (campaign.alteracaoPendente) return `Alteração aguardando aprovação de ${campaign.alteracaoPendente.enviadaPor.nome}`
    if (campaign.status === "aguardando_aprovacao") return isSubmitter ? "Aguardando aprovação de outra pessoa" : "Aguardando aprovação"
    return `Criada em ${format(new Date(campaign.criadaEm), "dd/MM/yyyy", { locale: ptBR })}`
}

/**
 * Rodapé do card: contexto à esquerda; à direita, ações em ícone com dica e só a ação principal do
 * status com texto (Submeter, Revisar).
 */
export function CampaignCardFooter({ campaign, href }: { campaign: CampaignListItemDto; href: string }) {
    const router = useRouter()
    const slug = useCompanySlug()
    const { can, userId } = usePermissions()
    const action = useCampaignAction()
    const awaiting = campaign.status === "aguardando_aprovacao"
    const isSubmitter = Boolean(userId) && campaign.submetidaPor === userId
    // #293: quem submeteu edita em aprovação; em andamento, sem alteração pendente, a edição vira alteração com aprovação.
    const changeable = CHANGE_STATUSES.includes(campaign.status) && !campaign.alteracaoPendente && can("campaigns.submit")
    const editable = can("campaigns.edit") && (EDITABLE_STATUSES.includes(campaign.status) || (awaiting && isSubmitter) || changeable)
    const editHref = EDITABLE_STATUSES.includes(campaign.status) ? href : `${href}?editar=1`
    const reviewChange = Boolean(campaign.alteracaoPendente) && can("campaigns.approve")
    const busy = action.isPending

    return (
        <div className="flex items-center justify-between gap-2 border-t pt-3">
            <span className="min-w-0 truncate text-xs text-subtlest">{contextLine(campaign, isSubmitter)}</span>
            <div className="flex shrink-0 items-center gap-050">
                <IconAction icon={editable ? Pencil : Eye} label={editable ? "Editar campanha" : "Ver campanha"} onClick={() => router.push(editable ? editHref : href)} />
                {awaiting && isSubmitter && can("campaigns.submit") && (
                    <IconAction icon={Undo2} label="Retirar da aprovação" busy={busy} onClick={() => action.mutate({ id: campaign.id, action: "withdraw" })} />
                )}
                {campaign.status === "rascunho" && can("campaigns.submit") && (
                    <Button
                        appearance="primary"
                        size="sm"
                        iconBefore="send"
                        className="ml-050"
                        isLoading={busy}
                        loadingLabel="Submetendo"
                        onClick={(event) => {
                            stop(event)
                            action.mutate({ id: campaign.id, action: "submit" })
                        }}
                    >
                        Submeter
                    </Button>
                )}
                {reviewChange && (
                    <Button asChild appearance="primary" size="sm" iconBefore="shield-check" className="ml-050">
                        <Link href={changeReviewHref(slug, campaign.id)} onClick={stop}>
                            Revisar alteração
                        </Link>
                    </Button>
                )}
                {awaiting && can("campaigns.approve") && !isSubmitter && (
                    <Button asChild appearance="primary" size="sm" iconBefore="shield-check" className="ml-050">
                        <Link href={href} onClick={stop}>
                            Revisar
                        </Link>
                    </Button>
                )}
            </div>
        </div>
    )
}
