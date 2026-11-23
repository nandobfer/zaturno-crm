"use client"

import { useCallback, useMemo } from "react"
import { AlertTriangle, Download, ListX } from "lucide-react"
import { BULK_BAR_CLEARANCE } from "@/components/bulk/BulkActionBar"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { ListPagination } from "@/components/ui/list-pagination"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { DEFAULT_FUNNEL_BOARD } from "../../board"
import { tableFilterBody, type FunnelFilters } from "../../hooks/useFunnel"
import { useExportLeads } from "../../hooks/useFunnelBulk"
import { useFunnelBoard } from "../../hooks/useFunnelBoard"
import type { FunnelListState } from "../../hooks/useFunnelList"
import { useLeadBulkFlow } from "../../hooks/useLeadBulkFlow"
import { useLeadSelection } from "../../hooks/useLeadSelection"
import type { LeadSelectionBody } from "../../schemas"
import { nextTableSort, parseTableSort, serializeTableSort, TABLE_PAGE_SIZES, type TableColumnKey, type TablePageSize } from "../../utils/lead-table"
import { LostReasonDialog } from "../LostReasonDialog"
import { BulkMoveDialog } from "./BulkMoveDialog"
import { BulkResultDialog } from "./BulkResultDialog"
import { ColumnsMenu } from "./ColumnsMenu"
import { LeadBulkBar, type BulkPermissions } from "./LeadBulkBar"
import { LeadTable, type LeadRowActions } from "./LeadTable"

const number = (value: number) => value.toLocaleString("pt-BR")
const leads = (count: number) => (count === 1 ? "1 lead" : `${number(count)} leads`)

interface FunnelListViewProps {
    list: FunnelListState
    filters: FunnelFilters
    onFiltersChange: (patch: Partial<FunnelFilters>) => void
    members: CompanyMemberOption[]
    permissions: BulkPermissions
    canSkipJustification: boolean
    actions: LeadRowActions
}

/**
 * Visão Lista do funil: colunas escolhidas, ordenação pelo cabeçalho, paginação no
 * servidor, seleção (página ou todos do filtro) e ações em lote com confirmação e resumo.
 */
export function FunnelListView({ list, filters, onFiltersChange, members, permissions, canSkipJustification, actions }: FunnelListViewProps) {
    const { table, columns, fields, pageSize, unclosedIssue } = list
    const board = useFunnelBoard().board ?? DEFAULT_FUNNEL_BOARD
    const rows = useMemo(() => table.data?.items ?? [], [table.data])
    const total = table.data?.total ?? 0
    const page = Math.max(1, Number(filters.pagina) || 1)
    const sort = parseTableSort(filters.ordem)
    // Trocar de página mantém a seleção; mudar filtro ou ordenação a zera.
    const selection = useLeadSelection(JSON.stringify({ ...filters, pagina: "" }))
    const canSelect = permissions.assign || permissions.move || permissions.markLost || permissions.export
    const count = selection.count(total)
    const pageIds = rows.map((row) => row.id)

    const currentSelection = useCallback(
        (): LeadSelectionBody => (selection.allFilter ? { tipo: "filtro", filtros: tableFilterBody(filters) } : { tipo: "ids", ids: [...selection.ids] }),
        [filters, selection.allFilter, selection.ids],
    )
    const flow = useLeadBulkFlow({ selection: currentSelection, board, onApplied: selection.clear })
    const exporter = useExportLeads()
    const exportLeads = () =>
        exporter.mutate({ selecao: count > 0 ? currentSelection() : { tipo: "filtro", filtros: tableFilterBody(filters) }, ordem: filters.ordem || undefined, colunas: columns })

    const onSort = (column: TableColumnKey) => onFiltersChange({ ordem: serializeTableSort(nextTableSort(sort, column)), pagina: "" })

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-end gap-2">
                <ColumnsMenu visible={columns} fields={fields} onChange={list.setColumns} />
                {permissions.export && (
                    <Button variant="outline" className="h-9 px-4" onClick={exportLeads} disabled={exporter.isPending || total === 0 || Boolean(unclosedIssue)}>
                        <Download aria-hidden /> Exportar
                    </Button>
                )}
            </div>

            {filters.cotacao === "nao_fechada" && table.data?.cotacaoCompraIgnorada && (
                <p className="flex items-start gap-1.5 text-xs text-warning" role="status">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    Cotação não fechada: sem histórico de compras, quem comprou depois da cotação não sai da lista. Configure o histórico em Fontes de dados.
                </p>
            )}
            {unclosedIssue && (
                <p className="flex items-start gap-1.5 text-sm text-danger" role="alert" data-testid="funnel-unclosed-issue">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>
                        Cotação não fechada: {unclosedIssue.replace(/\.$/, "")}. A lista volta a atualizar quando os recortes estiverem completos.
                    </span>
                </p>
            )}
            {table.isLoading ? (
                <div className="space-y-2 rounded-md border p-3" aria-busy="true">
                    {Array.from({ length: 8 }).map((_, index) => (
                        <Skeleton key={index} className="h-12 w-full" />
                    ))}
                </div>
            ) : unclosedIssue && !table.data ? null : table.isError || !table.data ? (
                <ErrorState onRetry={() => void table.refetch()} />
            ) : rows.length === 0 ? (
                <div className="rounded-md border">
                    <EmptyState icon={ListX} title="Nenhum lead encontrado" description="Ajuste os filtros para ver mais leads." />
                </div>
            ) : (
                <>
                    <LeadTable rows={rows} columns={columns} fields={fields} sort={sort} onSort={onSort} selection={canSelect ? selection : null} actions={actions} />
                    <ListPagination
                        page={page}
                        pageSize={pageSize}
                        total={total}
                        onPageChange={(next) => onFiltersChange({ pagina: next > 1 ? String(next) : "" })}
                        pageSizes={TABLE_PAGE_SIZES}
                        onPageSizeChange={(size) => {
                            list.setPageSize(size as TablePageSize)
                            onFiltersChange({ pagina: "" })
                        }}
                        className={count > 0 ? BULK_BAR_CLEARANCE : undefined}
                    />
                </>
            )}

            <LeadBulkBar
                count={count}
                total={total}
                canSelectAll={!selection.allFilter && total > pageIds.length && selection.stateOf(pageIds) === true}
                allFilter={selection.allFilter}
                members={members}
                permissions={permissions}
                pending={flow.pending || exporter.isPending}
                onSelectAll={selection.selectAllFilter}
                onClear={selection.clear}
                onAssign={flow.openAssign}
                onMove={flow.openMove}
                onMarkLost={flow.openLost}
                onExport={exportLeads}
            />
            <BulkMoveDialog
                open={flow.dialog?.kind === "mover"}
                board={board}
                count={count}
                comCotacaoAberta={flow.comCotacaoAberta}
                canSkipJustification={canSkipJustification}
                pending={flow.pending}
                onCancel={flow.cancel}
                onConfirm={flow.confirmMove}
            />
            <LostReasonDialog
                leadName={flow.dialog?.kind === "perder" ? leads(count) : null}
                onOpenChange={(open) => !open && flow.cancel()}
                onConfirm={flow.confirmLost}
                title={`Marcar ${leads(count)} como perdido${count === 1 ? "" : "s"}?`}
                description="O mesmo motivo vale para todos. Os leads saem das colunas ativas e o motivo fica no histórico de cada um."
                confirmLabel={`Marcar ${leads(count)}`}
            />
            <ConfirmDialog
                open={flow.dialog?.kind === "atribuir"}
                onOpenChange={(open) => !open && flow.cancel()}
                title={`Atribuir ${leads(count)} a ${flow.dialog?.kind === "atribuir" ? (flow.dialog.nome ?? "este responsável") : ""}?`}
                description="Cada lead registra a troca de responsável no histórico."
                confirmLabel="Atribuir"
                pending={flow.pending}
                onConfirm={flow.confirmAssign}
            />
            <BulkResultDialog result={flow.result} onClose={flow.closeResult} />
        </div>
    )
}
