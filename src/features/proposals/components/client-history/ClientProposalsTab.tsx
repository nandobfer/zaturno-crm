"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { EyeOff, FileText, KanbanSquare, SearchX } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ListPagination } from "@/components/ui/list-pagination"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { effectiveShowCancelled, useClientHistoryPreference } from "@/features/sales-settings/hooks/useClientHistoryPreference"
import { useClientHistoryView } from "../../hooks/useClientHistoryView"
import { useDownloadDocumentPdf } from "../../hooks/useDocumentPdf"
import type { ClientDocumentDto } from "../../types"
import { DEFAULT_HISTORY_FILTERS, hasActiveFilters, HISTORY_PAGE_SIZE, type HistoryFilters } from "../../utils/client-history"
import { ClientHistoryFilters } from "./ClientHistoryFilters"
import type { ClientHistoryRowActions } from "./ClientHistoryRow"
import { ClientHistoryTable } from "./ClientHistoryTable"
import { DocumentPdfDialog } from "./DocumentPdfDialog"
import { ProposalSummaryCards } from "./ProposalSummaryCards"

export interface ClientHistoryPermissions {
    /** `quotes.view`: as cotações entram na tabela, no filtro Categoria e nos cards. */
    cotacoes: boolean
    /** `proposals.view`: as propostas entram. */
    propostas: boolean
    /** `quotes.send`: "Baixar PDF" da cotação (o PDF atual). */
    baixarCotacao: boolean
}

interface ClientProposalsTabProps {
    query: { data?: ClientDocumentDto[]; isLoading: boolean; isError: boolean; refetch: () => unknown }
    filters: HistoryFilters
    /** Página da tabela (1 em diante). */
    page: number
    /** Mudar um filtro volta à página 1; `pagina` muda só a página. */
    onFiltersChange: (patch: Partial<HistoryFilters> & { pagina?: string }) => void
    /** Ficha do funil (cliente com lead e quem vê o funil); `null` = linhas não clicáveis. */
    funnelHref: string | null
    can: ClientHistoryPermissions
}

const stateMotion = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

/**
 * Aba "Cotações e propostas": cards do cliente inteiro (vigentes; Canceladas com a configuração
 * efetiva ligada), filtros na URL e a tabela paginada (25 por página) com as versões de cada proposta
 * agrupadas. Clicar na linha leva ao funil; o PDF abre num modal. Resultado, aceitar, cancelar,
 * gerar e enviar ficam no funil.
 */
export function ClientProposalsTab({ query, filters, page, onFiltersChange, funnelHref, can }: ClientProposalsTabProps) {
    const router = useRouter()
    const preference = useClientHistoryPreference()
    const exibirCanceladas = effectiveShowCancelled(preference.data)
    const view = useClientHistoryView(query.data, filters, page, { exibirCanceladas, tipos: { cotacoes: can.cotacoes, propostas: can.propostas } })
    const download = useDownloadDocumentPdf()
    const [viewing, setViewing] = useState<ClientDocumentDto | null>(null)

    if (query.isLoading) {
        return (
            <div className="space-y-4" aria-busy="true" aria-label="Carregando o histórico">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-20 w-full" />)}
                </div>
                <CadastroTableCard>
                    <CadastroTableSkeleton columns={7} rows={6} />
                </CadastroTableCard>
            </div>
        )
    }
    if (query.isError) return <ErrorState title="Não foi possível carregar o histórico." onRetry={() => void query.refetch()} retryLabel="Tentar de novo" />
    if (view.total === 0) {
        return (
            <EmptyState icon={FileText} title="Nenhuma proposta ou cotação enviada" description="Os documentos gerados para este cliente no funil aparecem aqui.">
                {funnelHref && (
                    <Button asChild size="sm" variant="outline">
                        <Link href={funnelHref}>
                            <KanbanSquare className="mr-1.5 h-4 w-4" aria-hidden /> Ver no funil
                        </Link>
                    </Button>
                )}
            </EmptyState>
        )
    }

    const clear = () => onFiltersChange({ ...DEFAULT_HISTORY_FILTERS })
    const canDownload = (doc: ClientDocumentDto) => (doc.tipo === "proposta" ? true : can.baixarCotacao && doc.itens > 0)
    const actionsOf = (doc: ClientDocumentDto): ClientHistoryRowActions => ({
        onView: setViewing,
        onDownload: canDownload(doc) ? download : null,
        onOpenFunnel: funnelHref ? () => router.push(funnelHref) : null,
    })
    const state = view.items.length === 0 ? "cancelled-only" : view.filtered.length === 0 ? "empty" : "list"

    return (
        <div className="space-y-4">
            <ProposalSummaryCards summary={view.summary} />
            <ClientHistoryFilters
                filters={view.active}
                total={view.filtered.length}
                showCategory={can.cotacoes && can.propostas}
                showCancelled={exibirCanceladas}
                onChange={(patch) => onFiltersChange(patch)}
                onClear={clear}
            />
            <CadastroTableCard>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={state} {...stateMotion}>
                        {state === "cancelled-only" && <EmptyState icon={EyeOff} title="Só há documentos cancelados." description="Ligue “Mostrar canceladas” para vê-los." className="py-8" />}
                        {state === "empty" && (
                            <EmptyState icon={SearchX} title="Nenhum documento com estes filtros." actionLabel={hasActiveFilters(view.active) ? "Limpar filtros" : undefined} onAction={hasActiveFilters(view.active) ? clear : undefined} className="py-8" />
                        )}
                        {state === "list" && (
                            <div className="space-y-2">
                                <ClientHistoryTable
                                    groups={view.page.items}
                                    actionsOf={actionsOf}
                                    isExpanded={view.isExpanded}
                                    onToggle={view.toggle}
                                    expandAll={{ active: view.expandAll, visible: view.hasVersions, onToggle: view.toggleAll }}
                                />
                                <ListPagination page={view.page.page} pageSize={HISTORY_PAGE_SIZE} total={view.filtered.length} onPageChange={(next) => onFiltersChange({ pagina: next > 1 ? String(next) : "" })} />
                            </div>
                        )}
                    </motion.div>
                </AnimatePresence>
            </CadastroTableCard>
            <DocumentPdfDialog doc={viewing} onOpenChange={(open) => !open && setViewing(null)} onDownload={viewing && canDownload(viewing) ? download : null} />
        </div>
    )
}
