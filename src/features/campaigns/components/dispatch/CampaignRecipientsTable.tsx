"use client"

import { useEffect, useRef } from "react"
import Link from "next/link"
import { motion, useReducedMotion } from "framer-motion"
import { useVirtualizer } from "@tanstack/react-virtual"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Loader2, MessageCircle, Users } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { apiErrorMessage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useCampaignRecipients } from "../../hooks/useCampaignDispatch"
import type { CampaignRecipientRowDto } from "../../types"
import { RecipientStatePill } from "./RecipientStatePill"

const ROW_HEIGHT = 68
const VIRTUALIZE_ABOVE = 50
const GRID = "grid grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.5fr)] items-center gap-4 px-3"
const TH = "text-xs font-bold uppercase tracking-wider text-muted-foreground"

const fmt = (iso: string | null) => (iso ? format(new Date(iso), "dd/MM HH:mm", { locale: ptBR }) : null)

function ReplyCell({ row, canOpen }: { row: CampaignRecipientRowDto; canOpen: boolean }) {
    const slug = useCompanySlug()
    const reply = row.resposta
    if (!reply) return <span className="text-xs text-muted-foreground">{row.respondeuEm ? `Respondeu ${fmt(row.respondeuEm)}` : "—"}</span>
    const content = (
        <>
            <span className="line-clamp-2 text-sm">{reply.previa}</span>
            <span className="text-[11px] text-muted-foreground">{fmt(reply.em)}</span>
        </>
    )
    if (!canOpen) return <span className="flex min-w-0 flex-col" title={reply.previa}>{content}</span>
    return (
        <Link
            href={`/${slug}/atendimento?conversa=${reply.conversationId}`}
            className="group flex min-w-0 items-start gap-2 rounded-md p-1 -m-1 transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={`${reply.previa} — abrir a conversa`}
        >
            <MessageCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
            <span className="flex min-w-0 flex-col">{content}</span>
        </Link>
    )
}

function Row({ row, canOpen }: { row: CampaignRecipientRowDto; canOpen: boolean }) {
    return (
        <div className={cn(GRID, "h-full border-b text-sm hover:bg-muted/50")}>
            <span className="min-w-0">
                <span className="block truncate font-medium">{row.cliente ?? "Cliente"}</span>
                <span className="block truncate text-xs text-muted-foreground">
                    {row.contato ?? "Contato"} · {row.numero}
                </span>
            </span>
            <span className="flex min-w-0 flex-col items-start gap-1">
                <RecipientStatePill estado={row.estado} entrega={row.entrega} />
                {row.falha && (
                    <span className="line-clamp-2 text-[11px] text-destructive" title={row.falha}>
                        {row.falha}
                    </span>
                )}
            </span>
            <span className="text-xs tabular-nums">
                {fmt(row.enviadoEm) ?? <span className="text-muted-foreground">—</span>}
                {row.tentativas > 1 && <span className="block text-[11px] text-muted-foreground">{row.tentativas} tentativas</span>}
            </span>
            <ReplyCell row={row} canOpen={canOpen} />
        </div>
    )
}

interface CampaignRecipientsTableProps {
    campaignId: string
    estados: string[]
    hasFilters: boolean
    onClearFilters: () => void
    /** Linhas carregadas até agora (contador do cartão de filtros). */
    onLoaded?: (count: number, complete: boolean) => void
}

/**
 * Envios da campanha: destinatário, estado (com o motivo da falha), envio/entrega e
 * a primeira resposta (abre a conversa). Rolagem infinita; acima de 50 linhas, virtualizada.
 */
export function CampaignRecipientsTable({ campaignId, estados, hasFilters, onClearFilters, onLoaded }: CampaignRecipientsTableProps) {
    const { can } = usePermissions()
    const query = useCampaignRecipients(campaignId, estados, true)
    const items = query.data?.pages.flatMap((page) => page.destinatarios) ?? []
    const scrollRef = useRef<HTMLDivElement>(null)
    const reduceMotion = useReducedMotion()
    const virtualize = items.length > VIRTUALIZE_ABOVE
    const virtualizer = useVirtualizer({ count: items.length, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_HEIGHT, overscan: 8 })
    const virtualItems = virtualizer.getVirtualItems()
    const lastIndex = virtualize ? (virtualItems[virtualItems.length - 1]?.index ?? 0) : items.length - 1
    const { hasNextPage, isFetchingNextPage, fetchNextPage } = query
    const canOpen = can("conversations.view")

    useEffect(() => {
        if (hasNextPage && !isFetchingNextPage && lastIndex >= items.length - 10) void fetchNextPage()
    }, [hasNextPage, isFetchingNextPage, lastIndex, items.length, fetchNextPage])

    useEffect(() => {
        if (query.isSuccess) onLoaded?.(items.length, !hasNextPage)
    }, [query.isSuccess, items.length, hasNextPage, onLoaded])

    if (query.isPending) return <CadastroTableSkeleton columns={4} rows={6} />
    if (query.isError) return <ErrorState title="Não foi possível consultar os envios" description={apiErrorMessage(query.error, "O servidor não respondeu.")} onRetry={() => void query.refetch()} />
    if (items.length === 0) {
        return (
            <EmptyState
                icon={Users}
                title={hasFilters ? "Nenhum envio com esses filtros" : "Nenhum destinatário"}
                description={hasFilters ? "Ajuste ou limpe os filtros para ver os envios." : "Os destinatários aparecem aqui quando a campanha é publicada."}
                actionLabel={hasFilters ? "Limpar filtros" : undefined}
                onAction={onClearFilters}
            />
        )
    }
    return (
        <div className="overflow-x-auto">
            <div className="min-w-[760px]">
                <div className={cn(GRID, "border-b py-3")}>
                    <span className={TH}>Destinatário</span>
                    <span className={TH}>Estado</span>
                    <span className={TH}>Enviado</span>
                    <span className={TH}>Resposta</span>
                </div>
                <div ref={scrollRef} className="max-h-[calc(100vh-22rem)] min-h-[240px] overflow-y-auto" data-testid="recipients-scroll">
                    {virtualize ? (
                        <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                            {virtualItems.map((item) => (
                                <div key={items[item.index]!.recipientId} style={{ position: "absolute", top: 0, left: 0, right: 0, height: ROW_HEIGHT, transform: `translateY(${item.start}px)` }}>
                                    <Row row={items[item.index]!} canOpen={canOpen} />
                                </div>
                            ))}
                        </div>
                    ) : (
                        items.map((row, index) => (
                            <motion.div key={row.recipientId} initial={reduceMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, delay: Math.min(index, 10) * 0.02 }} style={{ height: ROW_HEIGHT }}>
                                <Row row={row} canOpen={canOpen} />
                            </motion.div>
                        ))
                    )}
                    {isFetchingNextPage && (
                        <p className="flex items-center justify-center gap-2 py-3 text-xs text-muted-foreground">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Carregando mais envios...
                        </p>
                    )}
                </div>
            </div>
        </div>
    )
}
