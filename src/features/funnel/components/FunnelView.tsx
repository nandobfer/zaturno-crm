"use client"

import { useCallback, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { useQueryClient } from "@tanstack/react-query"
import { Archive, Building2, ChevronLeft, ChevronRight, Shuffle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCompanyBranches, useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { QuickClientDialog } from "@/features/clients/components/QuickClientDialog"
import { ACTIVE_STAGES, OPEN_STAGES, type CreatableStage } from "../constants"
import { DEFAULT_FUNNEL_FILTERS, funnelKeys, useFunnel, type FunnelFilters as FunnelFiltersValues } from "../hooks/useFunnel"
import { useFunnelList } from "../hooks/useFunnelList"
import { useFunnelView } from "../hooks/useFunnelPreferences"
import { useAssignLeads } from "../hooks/useFunnelMutations"
import { useGuardedMove } from "../hooks/useGuardedMove"
import { QuoteMoveDialogs } from "./quotes/QuoteMoveDialogs"
import { useFunnelRealtime } from "../hooks/useFunnelRealtime"
import type { LeadCardDto } from "../types"
import { BulkAssignBar } from "./BulkAssignBar"
import { ConvertRequirementFlow } from "./ConvertRequirementFlow"
import { FunnelBoard } from "./FunnelBoard"
import { FUNNEL_FILTER_SCHEMA, FunnelFilters } from "./FunnelFilters"
import type { LeadCardActions } from "./LeadCard"
import { LostReasonDialog } from "./LostReasonDialog"
import { MoveJustificationDialog } from "./MoveJustificationDialog"
import { OutcomesPanel } from "./OutcomesPanel"
import { RoundRobinDialog } from "./RoundRobinDialog"
import { LeadImportControls } from "./LeadImportControls"
import { NewLeadDialog } from "./new-lead/NewLeadDialog"
import { FunnelListView } from "./list/FunnelListView"
import { UnlinkedLeadDialog } from "./UnlinkedLeadDialog"
import { PAGE_TITLES } from "@/features/layout/page-titles"

/** Troca Kanban ↔ Lista (`AnimatePresence mode="wait"`). */
const VIEW_SWAP = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.2 } } as const

/**
 * Tela do funil (US2): filtros na URL, Exibir Kanban/Lista (lembrado no navegador; Kanban na
 * primeira vez), kanban animado, desfechos, atribuição e rodízio; a Lista (GO-DEV-754) tem
 * colunas, ordenação, paginação e ações em lote.
 */
export function FunnelView({ campaigns = [] }: { campaigns?: Array<{ id: string; label: string }> }) {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can, userId } = usePermissions()
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_FUNNEL_FILTERS, FUNNEL_FILTER_SCHEMA)
    const [view, setView] = useFunnelView()
    const isList = view === "lista"
    const queryClient = useQueryClient()
    // Mudar qualquer filtro ou a ordenação volta para a página 1; só trocar de página mantém o resto.
    const changeFilters = useCallback((next: FunnelFiltersValues) => setFilters({ ...next, pagina: next.pagina !== filters.pagina ? next.pagina : "" }), [filters.pagina, setFilters])
    const { data: board, isLoading, isError, refetch } = useFunnel(filters, !isList)
    const list = useFunnelList(filters, isList)
    const refreshList = useCallback(() => void queryClient.invalidateQueries({ queryKey: [...funnelKeys.all(slug), "table"] }), [queryClient, slug])
    const branches = useCompanyBranches("funnel")
    const members = useCompanyMembers()
    const { move, justification, quoteGuard, requestMove, converting, cancel: cancelConversion, complete: completeConversion } = useGuardedMove(board, { canQuote: can("quotes.edit"), canLink: can("clients.edit") })
    const assign = useAssignLeads()
    useFunnelRealtime()

    const [selected, setSelected] = useState<Set<string>>(new Set())
    const [outcomesOpen, setOutcomesOpen] = useState(false)
    const [losing, setLosing] = useState<LeadCardDto | null>(null)
    const [roundRobinOpen, setRoundRobinOpen] = useState(false)
    const [creatingClient, setCreatingClient] = useState(false)
    const [newLeadStage, setNewLeadStage] = useState<CreatableStage | null>(null)
    const [unlinked, setUnlinked] = useState<LeadCardDto | null>(null)

    const goToProfile = useCallback((clientId: string) => router.push(`/${slug}/funil/${clientId}${window.location.search}`), [router, slug])
    // Lead sem cliente não tem ficha: abre o diálogo para vincular ou cadastrar o cliente.
    const openProfile = useCallback((card: LeadCardDto) => (card.clientId ? goToProfile(card.clientId) : setUnlinked(card)), [goToProfile])
    const inFunnel = useMemo(
        () => new Set(board ? OPEN_STAGES.flatMap((stage) => board.colunas[stage].cards.map((card) => card.clientId).filter((id): id is string => Boolean(id))) : []),
        [board],
    )
    const meName = members.data?.find((member) => member.id === userId)?.nome ?? null

    const actionsFor = useCallback(
        (card: LeadCardDto): LeadCardActions => ({
            members: members.data ?? [],
            canAssign: can("funnel.assign"),
            canSelect: can("funnel.assign_bulk"),
            canMarkLost: can("funnel.mark_lost"),
            selected: selected.has(card.id),
            onToggleSelect: () =>
                setSelected((current) => {
                    const next = new Set(current)
                    if (next.has(card.id)) next.delete(card.id)
                    else next.add(card.id)
                    return next
                }),
            onAssign: (id, nome) => assign.mutate({ leadIds: [card.id], responsavelId: id, responsavelNome: nome }),
            onOpen: () => openProfile(card),
            onOpenChat: () => router.push(`/${slug}/atendimento?conversa=${card.conversationId}`),
            onMarkLost: () => setLosing(card),
        }),
        [assign, can, members.data, openProfile, router, selected, slug],
    )

    const totalActive = useMemo(() => (board ? ACTIVE_STAGES.reduce((sum, stage) => sum + board.colunas[stage].total, 0) : 0), [board])
    const outcomesCount = (board?.desfechos.perdido.length ?? 0) + (board?.desfechos.opt_out.length ?? 0)

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.funnel} description="Prospecção → Lead → Venda quente → Convertido. Arraste os cards para mover; a ordem muda só pela sua ação.">
                {!isList && can("funnel.round_robin") && (
                    <Button variant="outline" className="h-9 px-4" onClick={() => setRoundRobinOpen(true)}>
                        <Shuffle aria-hidden /> Rodízio
                    </Button>
                )}
                {can("funnel.import") && <LeadImportControls />}
                {!isList && (
                    <Button variant="outline" className="h-9 px-4" aria-expanded={outcomesOpen} onClick={() => setOutcomesOpen((open) => !open)}>
                        <Archive aria-hidden /> Perdidos / opt-out ({outcomesCount})
                        {outcomesOpen ? <ChevronRight aria-hidden /> : <ChevronLeft aria-hidden />}
                    </Button>
                )}
                {can("clients.edit") && (
                    <Button className="h-9 px-4" onClick={() => setCreatingClient(true)}>
                        <Building2 aria-hidden /> Novo cliente
                    </Button>
                )}
            </CadastroHeader>
            <FunnelFilters
                values={filters}
                onChange={changeFilters}
                onClear={resetFilters}
                total={isList ? (list.table.data?.total ?? 0) : totalActive + outcomesCount}
                branches={branches.data ?? []}
                members={members.data ?? []}
                campaigns={campaigns}
                view={view}
                onViewChange={setView}
            />

            <AnimatePresence mode="wait" initial={false}>
                {isList ? (
                    <motion.div key="lista" {...VIEW_SWAP}>
                        <FunnelListView
                            list={list}
                            filters={filters}
                            onFiltersChange={(patch) => changeFilters({ ...filters, ...patch })}
                            members={members.data ?? []}
                            permissions={{
                                assign: can("funnel.assign_bulk"),
                                move: can("funnel.move_bulk") && can("funnel.move"),
                                markLost: can("funnel.mark_lost_bulk") && can("funnel.mark_lost"),
                                export: can("funnel.export"),
                            }}
                            canSkipJustification={can("funnel.move_unjustified")}
                            actions={{
                                canMarkLost: can("funnel.mark_lost"),
                                onOpen: openProfile,
                                onOpenChat: (row) => router.push(`/${slug}/atendimento?conversa=${row.conversationId}`),
                                onMarkLost: setLosing,
                            }}
                        />
                    </motion.div>
                ) : (
                    <motion.div key="kanban" {...VIEW_SWAP}>
                        {isLoading ? (
                            <div className="grid grid-cols-4 gap-3" aria-busy="true">
                                {ACTIVE_STAGES.map((stage) => (
                                    <Skeleton key={stage} className="h-[560px] w-full" />
                                ))}
                            </div>
                        ) : isError || !board ? (
                            <ErrorState onRetry={() => void refetch()} />
                        ) : (
                            <>
                                <div className="flex items-start gap-3 overflow-x-auto pb-4">
                                    <FunnelBoard
                                        board={board}
                                        canDrag={can("funnel.move")}
                                        actionsFor={actionsFor}
                                        onMove={requestMove}
                                        onCreate={can("funnel.create") ? setNewLeadStage : undefined}
                                    />
                                    <OutcomesPanel
                                        open={outcomesOpen}
                                        onClose={() => setOutcomesOpen(false)}
                                        perdidos={board.desfechos.perdido}
                                        optOut={board.desfechos.opt_out}
                                        canReopen={can("funnel.reopen")}
                                        onReopen={(card) => justification.request(card, { etapa: "lead" }, "card")}
                                        onOpen={openProfile}
                                    />
                                </div>
                            </>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>

            {!isList && (
                <BulkAssignBar
                    count={selected.size}
                    members={members.data ?? []}
                    onClear={() => setSelected(new Set())}
                    onApply={(responsavelId, nome) => {
                        assign.mutate({ leadIds: [...selected], responsavelId, responsavelNome: nome })
                        setSelected(new Set())
                    }}
                />
            )}
            <LostReasonDialog
                leadName={losing?.razaoSocial ?? null}
                onOpenChange={(open) => !open && setLosing(null)}
                onConfirm={(motivo) => {
                    if (losing) move.mutate({ leadId: losing.id, etapa: "perdido", motivoPerda: motivo, caminho: "card" }, { onSettled: isList ? refreshList : undefined })
                    setLosing(null)
                }}
            />
            <MoveJustificationDialog pending={justification.pending} onCancel={justification.cancel} onConfirm={justification.confirm} />
            <ConvertRequirementFlow pending={converting} onCancel={cancelConversion} onReady={completeConversion} />
            <QuoteMoveDialogs guard={quoteGuard} />
            <RoundRobinDialog open={roundRobinOpen} onOpenChange={setRoundRobinOpen} members={members.data ?? []} />
            <QuickClientDialog open={creatingClient} onOpenChange={setCreatingClient} />
            <NewLeadDialog etapa={newLeadStage} onClose={() => setNewLeadStage(null)} inFunnel={inFunnel} me={{ id: userId, nome: meName }} canCreateClient={can("clients.edit")} />
            <UnlinkedLeadDialog
                card={unlinked}
                onClose={() => setUnlinked(null)}
                canLink={can("clients.edit")}
                onOpenChat={(conversationId) => router.push(`/${slug}/atendimento?conversa=${conversationId}`)}
                onLinked={goToProfile}
            />
        </div>
    )
}
