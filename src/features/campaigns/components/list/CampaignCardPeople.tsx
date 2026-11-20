"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { motion, useReducedMotion } from "framer-motion"
import { CheckCircle2, ShieldAlert, UserRound } from "lucide-react"
import { Popover } from "@/components/zaturno/popover"
import type { CampaignListItemDto } from "../../types"

/** Responsáveis no card: "Criada por", "Aprovada por … em dd/mm/aaaa" e o selo "Autoaprovada" com a justificativa. */
export function CampaignCardPeople({ campaign }: { campaign: CampaignListItemDto }) {
    const reduceMotion = useReducedMotion()
    const approval = campaign.aprovacaoResumo
    if (!campaign.criadaPor && !approval) return null
    return (
        <div className="space-y-1 text-xs" data-testid="campaign-card-people">
            {campaign.criadaPor && (
                <p className="flex min-w-0 items-center gap-1.5 text-subtlest">
                    <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="truncate">
                        Criada por <span className="font-medium text-default">{campaign.criadaPor.nome}</span>
                    </span>
                </p>
            )}
            {approval && (
                <motion.div initial={reduceMotion ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="space-y-1">
                    <p className="flex min-w-0 items-center gap-1.5 text-subtlest">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-icon-success" aria-hidden />
                        <span className="truncate">
                            Aprovada por <span className="font-medium text-default">{approval.por}</span> em {format(new Date(approval.em), "dd/MM/yyyy", { locale: ptBR })}
                        </span>
                    </p>
                    {approval.auto && (
                        <Popover
                            title="Justificativa da autoaprovação"
                            trigger={
                                <button
                                    type="button"
                                    className="pointer-events-auto flex w-full min-w-0 items-start gap-1.5 rounded-md border border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning px-2 py-1 text-left text-warning hover:bg-[color-mix(in_oklab,var(--sp-text-warning)_15%,transparent)]"
                                    aria-label="Ver justificativa da autoaprovação"
                                >
                                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                                    <span className="min-w-0">
                                        <span className="font-semibold">Autoaprovada</span>
                                        {approval.justificativa && <span className="line-clamp-2"> · {approval.justificativa}</span>}
                                    </span>
                                </button>
                            }
                        >
                            <p className="whitespace-pre-line text-subtle">{approval.justificativa ?? "Sem justificativa registrada."}</p>
                        </Popover>
                    )}
                </motion.div>
            )}
        </div>
    )
}
