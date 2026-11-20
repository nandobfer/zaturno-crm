"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { STAGE_LABEL, STAGE_RULE, type LeadStage } from "@/features/funnel/constants"
import type { LeadCardDto } from "@/features/funnel/types"
import { AssigneeSelect } from "@/features/funnel/components/AssigneeSelect"
import { InterestFlames } from "@/components/crm/interest-flames"
import { LostReasonDialog } from "@/features/funnel/components/LostReasonDialog"
import { MoveJustificationDialog } from "@/features/funnel/components/MoveJustificationDialog"
import { useAssignLeads, useMoveLead, useSetInterest } from "@/features/funnel/hooks/useFunnelMutations"
import { useJustifiedMove } from "@/features/funnel/hooks/useJustifiedMove"
import { useQuoteMoveGuard, type QuoteMoveExtra } from "@/features/funnel/hooks/useQuoteMoveGuard"
import { QuoteMoveDialogs } from "@/features/funnel/components/quotes/QuoteMoveDialogs"
import { cn } from "@/lib/utils"

const STAGE_BADGE: Record<LeadStage, string> = {
    prospeccao: "bg-stage-prospeccao",
    lead: "bg-stage-lead",
    venda_quente: "bg-stage-venda-quente",
    convertido: "bg-stage-convertido",
    perdido: "bg-stage-perdido",
    opt_out: "bg-stage-opt-out",
}

const NEXT: Partial<Record<LeadStage, LeadStage>> = { lead: "venda_quente", venda_quente: "convertido" }

/** Etapa do lead na ficha: regra da etapa, interesse, responsável e próximas ações (FR-028). */
export function StageSection({ lead, onChanged }: { lead: LeadCardDto | null; onChanged: () => void }) {
    const { can } = usePermissions()
    const members = useCompanyMembers(Boolean(lead))
    const move = useMoveLead()
    const quoteGuard = useQuoteMoveGuard()
    // Corrida (o servidor pediu a confirmação das cotações): confirma e repete com a mesma justificativa.
    const justification = useJustifiedMove(move, onChanged, (error, item) =>
        quoteGuard.handleError(error, { ...item.card, temCotacaoAberta: true }, item.target, (extra) =>
            move.mutate({ leadId: item.card.id, ...item.target, ...extra, caminho: item.caminho, ...(item.justificativa ? { justificativa: item.justificativa } : {}) }, { onSuccess: onChanged }),
        ),
    )
    const assign = useAssignLeads()
    const interest = useSetInterest()
    const [losing, setLosing] = useState(false)

    if (!lead) {
        return (
            <section className="space-y-2 rounded-xl border p-4" aria-labelledby="etapa-title">
                <h2 id="etapa-title" className="text-sm font-semibold">Funil</h2>
                <p className="text-sm font-medium">Cliente fora do funil</p>
                <p className="text-xs text-muted-foreground">
                    O cliente entra no funil, em Lead, quando mandar mensagem. Também dá para incluí-lo pelo &quot;+&quot; das colunas do funil ou por importação de planilha de leads.
                </p>
            </section>
        )
    }
    const next = NEXT[lead.etapa]
    const run = (etapa: LeadStage, motivoPerda?: string, extra: QuoteMoveExtra = {}): void =>
        move.mutate(
            { leadId: lead.id, etapa, motivoPerda, caminho: "card", ...extra },
            { onSuccess: onChanged, onError: (error) => quoteGuard.handleError(error, lead, { etapa }, (next) => run(etapa, motivoPerda, next)) },
        )
    // Converter pede a cotação aceita; voltar com cotações abertas confirma o cancelamento; mover fora
    // da categorização automática pede justificativa.
    const advance = (etapa: LeadStage) =>
        quoteGuard.guard(lead, { etapa }, (extra) => (etapa === "convertido" ? run(etapa, undefined, extra) : justification.request(lead, { etapa, ...extra }, "card")))

    return (
        <section className="space-y-3 rounded-xl border p-4" aria-labelledby="etapa-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="etapa-title" className="text-sm font-semibold">Etapa no funil</h2>
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold text-white", STAGE_BADGE[lead.etapa])}>{STAGE_LABEL[lead.etapa]}</span>
            </div>
            <p className="text-xs text-muted-foreground">{STAGE_RULE[lead.etapa]}</p>
            {lead.motivoPerda && <p className="text-xs">Motivo da perda: {lead.motivoPerda}</p>}
            <div className="flex flex-wrap items-center gap-4 text-sm">
                <span className="flex items-center gap-2">
                    Interesse
                    <InterestFlames value={lead.interesse} onChange={can("funnel.move") ? (value) => interest.mutate({ leadId: lead.id, interesse: value }, { onSuccess: onChanged }) : undefined} />
                </span>
                <span className="flex min-w-[220px] items-center gap-2">
                    Responsável
                    <AssigneeSelect
                        value={lead.responsavelId}
                        valueLabel={lead.responsavelNome}
                        members={members.data ?? []}
                        disabled={!can("funnel.assign")}
                        onChange={(id, nome) => assign.mutate({ leadIds: [lead.id], responsavelId: id, responsavelNome: nome }, { onSuccess: onChanged })}
                    />
                </span>
            </div>
            <div className="flex flex-wrap gap-2">
                {next && can("funnel.move") && (
                    <Button size="sm" appearance="primary" onClick={() => advance(next)} disabled={move.isPending}>
                        Mover para {STAGE_LABEL[next]}
                    </Button>
                )}
                {["prospeccao", "lead", "venda_quente"].includes(lead.etapa) && can("funnel.mark_lost") && (
                    <Button size="sm" onClick={() => setLosing(true)}>
                        Marcar como perdido
                    </Button>
                )}
                {(lead.etapa === "perdido" || lead.etapa === "convertido") && can("funnel.reopen") && (
                    <Button size="sm" iconBefore="rotate-ccw" onClick={() => advance("lead")}>
                        Reabrir como Lead
                    </Button>
                )}
            </div>
            <MoveJustificationDialog pending={justification.pending} onCancel={justification.cancel} onConfirm={justification.confirm} />
            <QuoteMoveDialogs guard={quoteGuard} />
            <LostReasonDialog
                leadName={losing ? "Este cliente" : null}
                onOpenChange={(open) => !open && setLosing(false)}
                onConfirm={(motivo) => {
                    setLosing(false)
                    run("perdido", motivo)
                }}
            />
        </section>
    )
}
