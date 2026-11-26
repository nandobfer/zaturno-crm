"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { useQueryClient } from "@tanstack/react-query"
import { Archive, Building2, ChevronLeft, ChevronRight, Settings2, Shuffle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCompanyBranches, useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { QuickClientDialog } from "@/features/clients/components/QuickClientDialog"
import { DEFAULT_FUNNEL_BOARD, isOpenStage, kanbanColumns, reopenStage, type FunnelColumnDto } from "../board"
import { DEFAULT_FUNNEL_FILTERS, funnelKeys, useFunnel, type FunnelFilters as FunnelFiltersValues } from "../hooks/useFunnel"
import { useFunnelList } from "../hooks/useFunnelList"
import { useFunnelStageVisibility, useFunnelView } from "../hooks/useFunnelPreferences"
import { useAssignLeads } from "../hooks/useFunnelMutations"
import { useFunnelBoard, useFunnelBoardRealtime } from "../hooks/useFunnelBoard"
import { useCreateFunnelColumn, useReorderFunnelColumns, useUpdateFunnelColumn } from "../hooks/useFunnelColumnMutations"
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
import { DeleteFunnelColumnDialog } from "./board/DeleteFunnelColumnDialog"
import { FunnelAutomationsPanel } from "./board/FunnelAutomationsPanel"
import { FunnelColumnFormDialog } from "./board/FunnelColumnFormDialog"
import { FunnelBoardSkeleton } from "./board/FunnelBoardSkeleton"
import { KANBAN_PAGE_CLASS, KANBAN_ROW_CLASS, KANBAN_VIEW_CLASS } from "./board-layout"
import { StageVisibilityMenu } from "./board/StageVisibilityMenu"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { guideTarget } from "@/features/guides/catalog/targets"
import { DisqualifyDialog } from "@/features/garimpeiro/components/DisqualifyDialog"
import { useDisqualifyOptions } from "@/features/garimpeiro/hooks/useDisqualify"

/** Troca Kanban ↔ Lista (`AnimatePresence mode="wait"`). */
const VIEW_SWAP = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.2 } } as const
const AUTOMATIONS_PANEL_ID = "funil-automacoes"

/**
 * Tela do funil: filtros na URL, Exibir Kanban/Lista (lembrado no navegador; Kanban na
 * primeira vez), kanban animado com as colunas da empresa (ZC-29), desfechos, atribuição e rodízio;
 * a Lista tem colunas, ordenação, paginação e ações em lote.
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

    const { board: funnelBoard } = useFunnelBoard()
    const config = funnelBoard ?? DEFAULT_FUNNEL_BOARD
    const kanban = useMemo(() => kanbanColumns(config), [config])
    const [hidden, setHidden] = useFunnelStageVisibility(slug)
    const visible = useMemo(() => kanban.filter((column) => !hidden.includes(column.key)), [kanban, hidden])
    const canConfigure = can("funnel.columns.edit")

    const canDisqualify = can("funnel.move") || can("funnel.mark_lost")
    const [disqualifying, setDisqualifying] = useState<LeadCardDto | null>(null)
    const disqualifyOptions = useDisqualifyOptions(canDisqualify)
    const { move, justification, quoteGuard, requestMove, converting, cancel: cancelConversion, complete: completeConversion } = useGuardedMove(board, {
        canQuote: can("quotes.edit"),
        canLink: can("clients.edit"),
        // Arrastar um lead do Agente Garimpeiro para a coluna de "Mover" da desqualificação abre "Desqualificar" (ZC-50).
        disqualifyColumn: disqualifyOptions.data?.coluna ?? null,
        onDisqualifyRequired: setDisqualifying,
    })
    const assign = useAssignLeads()
    const updateColumn = useUpdateFunnelColumn()
    const createColumn = useCreateFunnelColumn()
    const reorderColumns = useReorderFunnelColumns()
    useFunnelRealtime()
    useFunnelBoardRealtime()

    const [selected, setSelected] = useState<Set<string>>(new Set())
    const [outcomesOpen, setOutcomesOpen] = useState(false)
    const [automationsOpen, setAutomationsOpen] = useState(false)
    const [editing, setEditing] = useState<FunnelColumnDto | null>(null)
    const [creatingAfter, setCreatingAfter] = useState<{ afterKey: string | null } | null>(null)
    const [deleting, setDeleting] = useState<FunnelColumnDto | null>(null)
    const [losing, setLosing] = useState<LeadCardDto | null>(null)
    const [roundRobinOpen, setRoundRobinOpen] = useState(false)
    const [creatingClient, setCreatingClient] = useState(false)
    const [newLeadStage, setNewLeadStage] = useState<string | null>(null)
    const [unlinked, setUnlinked] = useState<LeadCardDto | null>(null)

    const goToProfile = useCallback((clientId: string) => router.push(`/${slug}/funil/${clientId}${window.location.search}`), [router, slug])
    // Lead sem cliente não tem ficha: abre o diálogo para vincular ou cadastrar o cliente.
    const openProfile = useCallback((card: LeadCardDto) => (card.clientId ? goToProfile(card.clientId) : setUnlinked(card)), [goToProfile])
    const inFunnel = useMemo(
        () =>
            new Set(
                board
                    ? Object.entries(board.colunas)
                          .filter(([key]) => isOpenStage(key))
                          .flatMap(([, column]) => column.cards.map((card) => card.clientId).filter((id): id is string => Boolean(id)))
                    : [],
            ),
        [board],
    )
    const meName = members.data?.find((member) => member.id === userId)?.nome ?? null

    // Filtro por etapa de um link antigo apontando para uma coluna que não existe mais: tira da URL.
    useEffect(() => {
        if (!funnelBoard || isList || !filters.etapa.length) return
        const known = filters.etapa.filter((key) => funnelBoard.colunas.some((column) => column.key === key))
        if (known.length !== filters.etapa.length) setFilters({ ...filters, etapa: known })
    }, [funnelBoard, filters, isList, setFilters])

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
            onDisqualify: canDisqualify ? () => setDisqualifying(card) : undefined,
        }),
        [assign, can, canDisqualify, members.data, openProfile, router, selected, slug],
    )

    const totalActive = useMemo(() => (board ? kanban.reduce((sum, column) => sum + (board.colunas[column.key]?.total ?? 0), 0) : 0), [board, kanban])
    const outcomesCount = (board?.desfechos.perdido.length ?? 0) + (board?.desfechos.opt_out.length ?? 0)

    return (
        <div className={KANBAN_PAGE_CLASS} data-testid="funnel-page">
            <CadastroHeader title={PAGE_TITLES.funnel} description="As colunas do funil são suas: renomeie, reordene e crie quantas precisar. Arraste os cards para mover; a ordem muda só pela sua ação.">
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
                    <motion.div key="kanban" {...VIEW_SWAP} className={KANBAN_VIEW_CLASS} data-testid="funnel-kanban">
                        {isLoading ? (
                            <FunnelBoardSkeleton />
                        ) : isError || !board ? (
                            <ErrorState onRetry={() => void refetch()} />
                        ) : (
                            <>
                                <div className="mb-2 flex flex-wrap items-center justify-end gap-2">
                                    <StageVisibilityMenu stages={kanban} hidden={hidden} onChange={setHidden} />
                                    {canConfigure && (
                                        <Button variant="outline" className="h-9 px-4" aria-expanded={automationsOpen} aria-controls={automationsOpen ? AUTOMATIONS_PANEL_ID : undefined} onClick={() => setAutomationsOpen((open) => !open)} {...guideTarget("funil.automacoes")}>
                                            <Settings2 aria-hidden /> Configurar automações
                                        </Button>
                                    )}
                                </div>
                                <div className={KANBAN_ROW_CLASS} data-testid="funnel-board-row">
                                    <FunnelBoard
                                        config={config}
                                        stages={visible}
                                        board={board}
                                        canDrag={can("funnel.move")}
                                        canConfigure={canConfigure}
                                        actionsFor={actionsFor}
                                        onMove={requestMove}
                                        onCreate={can("funnel.create") ? setNewLeadStage : undefined}
                                        onReorder={(ordem) => reorderColumns.mutate(ordem)}
                                        onEditColumn={setEditing}
                                        onDeleteColumn={setDeleting}
                                        onCreateAfter={(afterKey) => setCreatingAfter({ afterKey })}
                                    />
                                    <OutcomesPanel
                                        open={outcomesOpen}
                                        onClose={() => setOutcomesOpen(false)}
                                        perdidos={board.desfechos.perdido}
                                        optOut={board.desfechos.opt_out}
                                        canReopen={can("funnel.reopen")}
                                        onReopen={(card) => justification.request(card, { etapa: reopenStage(config) }, "card")}
                                        onOpen={openProfile}
                                        board={config}
                                        onEdit={canConfigure ? (column) => setEditing(column) : undefined}
                                    />
                                    {canConfigure && <FunnelAutomationsPanel board={config} open={automationsOpen} onClose={() => setAutomationsOpen(false)} panelId={AUTOMATIONS_PANEL_ID} />}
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
            <DisqualifyDialog lead={disqualifying ? { id: disqualifying.id, nome: disqualifying.razaoSocial } : null} onClose={() => setDisqualifying(null)} />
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
            <FunnelColumnFormDialog
                open={editing !== null}
                onOpenChange={(open) => !open && setEditing(null)}
                column={editing}
                saving={updateColumn.isPending}
                onSubmit={(data) => (editing ? updateColumn.mutateAsync({ key: editing.key, data }) : Promise.resolve())}
            />
            <FunnelColumnFormDialog
                open={creatingAfter !== null}
                onOpenChange={(open) => !open && setCreatingAfter(null)}
                column={null}
                afterKey={creatingAfter?.afterKey ?? null}
                saving={createColumn.isPending}
                onSubmit={(data) => createColumn.mutateAsync({ afterKey: creatingAfter?.afterKey ?? null, data })}
            />
            <DeleteFunnelColumnDialog board={config} column={deleting} onClose={() => setDeleting(null)} />
        </div>
    )
}
