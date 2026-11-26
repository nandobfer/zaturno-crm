"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { DEFAULT_FUNNEL_BOARD, columnOf, isOpenStage, nextKanbanColumn, reopenTarget } from "@/features/funnel/board"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import type { LeadCardDto } from "@/features/funnel/types"
import { AssigneeSelect } from "@/features/funnel/components/AssigneeSelect"
import { InterestFlames } from "@/components/crm/interest-flames"
import { LostReasonDialog } from "@/features/funnel/components/LostReasonDialog"
import { MoveJustificationDialog } from "@/features/funnel/components/MoveJustificationDialog"
import { useAssignLeads, useMoveLead, useSetInterest } from "@/features/funnel/hooks/useFunnelMutations"
import { useJustifiedMove } from "@/features/funnel/hooks/useJustifiedMove"
import { useQuoteMoveGuard, type QuoteMoveExtra } from "@/features/funnel/hooks/useQuoteMoveGuard"
import { QuoteMoveDialogs } from "@/features/funnel/components/quotes/QuoteMoveDialogs"
import { canBeDisqualified, DisqualifiedBadge } from "@/features/funnel/components/LeadBadges"
import { DisqualifyDialog } from "@/features/garimpeiro/components/DisqualifyDialog"

/** Etapa do lead na ficha: regra da etapa, interesse, responsável e próximas ações. */
export function StageSection({ lead, onChanged }: { lead: LeadCardDto | null; onChanged: () => void }) {
    const { can } = usePermissions()
    const { board: funnelBoard, labelOf: stageLabel, colorOf } = useFunnelBoard()
    const board = funnelBoard ?? DEFAULT_FUNNEL_BOARD
    const members = useCompanyMembers(Boolean(lead))
    const move = useMoveLead()
    const quoteGuard = useQuoteMoveGuard(board)
    // Corrida (o servidor pediu a confirmação das cotações): confirma e repete com a mesma justificativa.
    const justification = useJustifiedMove(move, onChanged, (error, item) =>
        quoteGuard.handleError(error, { ...item.card, temCotacaoAberta: true }, item.target, (extra) =>
            move.mutate({ leadId: item.card.id, ...item.target, ...extra, caminho: item.caminho, ...(item.justificativa ? { justificativa: item.justificativa } : {}) }, { onSuccess: onChanged }),
        ),
    )
    const assign = useAssignLeads()
    const interest = useSetInterest()
    const [losing, setLosing] = useState(false)
    const [disqualifying, setDisqualifying] = useState(false)

    if (!lead) {
        return (
            <section className="space-y-2 rounded-xl border p-4" aria-labelledby="etapa-title">
                <h2 id="etapa-title" className="text-sm font-semibold">Funil</h2>
                <p className="text-sm font-medium">Cliente fora do funil</p>
                <p className="text-xs text-muted-foreground">
                    O cliente entra no funil quando manda mensagem. Também dá para incluí-lo pelo &quot;+&quot; das colunas do funil ou por importação de planilha de leads.
                </p>
            </section>
        )
    }
    const next = nextKanbanColumn(board, lead.etapa)
    const reopen = isOpenStage(lead.etapa) ? null : reopenTarget(board, lead.etapa)
    const column = columnOf(board, lead.etapa)
    const run = (etapa: string, motivoPerda?: string, extra: QuoteMoveExtra = {}): void =>
        move.mutate(
            { leadId: lead.id, etapa, motivoPerda, caminho: "card", ...extra },
            { onSuccess: onChanged, onError: (error) => quoteGuard.handleError(error, lead, { etapa }, (next) => run(etapa, motivoPerda, next)) },
        )
    // Converter pede a cotação aceita; voltar com cotações abertas confirma o cancelamento; mover fora
    // da categorização automática pede justificativa.
    const advance = (etapa: string) =>
        quoteGuard.guard(lead, { etapa }, (extra) => (etapa === "convertido" ? run(etapa, undefined, extra) : justification.request(lead, { etapa, ...extra }, "card")))

    return (
        <section className="space-y-3 rounded-xl border p-4" aria-labelledby="etapa-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="etapa-title" className="text-sm font-semibold">Etapa no funil</h2>
                <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ backgroundColor: colorOf(lead.etapa) }}>{stageLabel(lead.etapa)}</span>
            </div>
            <p className="text-xs text-muted-foreground">{column?.descricao ?? "Esta coluna não existe mais no funil da empresa."}</p>
            {lead.motivoPerda && <p className="text-xs">Motivo da perda: {lead.motivoPerda}</p>}
            {lead.garimpagem?.desqualificacao && <DisqualifiedBadge texto={lead.garimpagem.desqualificacao.texto} />}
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
                    <Button size="sm" appearance="primary" onClick={() => advance(next.key)} disabled={move.isPending}>
                        Mover para {next.nome}
                    </Button>
                )}
                {isOpenStage(lead.etapa) && can("funnel.mark_lost") && (
                    <Button size="sm" onClick={() => setLosing(true)}>
                        Marcar como perdido
                    </Button>
                )}
                {canBeDisqualified(lead) && (can("funnel.move") || can("funnel.mark_lost")) && (
                    <Button size="sm" iconBefore="ban" onClick={() => setDisqualifying(true)}>
                        Desqualificar
                    </Button>
                )}
                {reopen && can("funnel.reopen") && (
                    <Button size="sm" iconBefore="rotate-ccw" onClick={() => advance(reopen)}>
                        Reabrir em {stageLabel(reopen)}
                    </Button>
                )}
            </div>
            <MoveJustificationDialog pending={justification.pending} onCancel={justification.cancel} onConfirm={justification.confirm} />
            <QuoteMoveDialogs guard={quoteGuard} />
            <DisqualifyDialog
                lead={disqualifying ? { id: lead.id, nome: "Este cliente" } : null}
                onClose={() => {
                    setDisqualifying(false)
                    onChanged()
                }}
            />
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
