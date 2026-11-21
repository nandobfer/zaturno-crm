"use client"

import { useMemo, type ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AlertTriangle, FileText, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { WhatsAppNotConfiguredNotice } from "@/features/whatsapp/components/WhatsAppNotConfiguredNotice"
import { WHATSAPP_NOT_CONFIGURED } from "@/features/whatsapp/constants"
import type { WhatsAppTemplateListDto } from "../../../types"
import { matchesSearch } from "../../../utils/template-format"
import { TemplateFilters, type TemplateListFilters } from "./TemplateFilters"
import { TemplateRow, type TemplateRowMode } from "./TemplateRow"

const collapse = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.18 } } as const

interface TemplateListProps {
    data: WhatsAppTemplateListDto | undefined
    isLoading: boolean
    isError: boolean
    error: unknown
    onRetry: () => void
    onSync?: () => void
    syncing?: boolean
    filters: TemplateListFilters
    onFiltersChange: (filters: TemplateListFilters) => void
    onClearFilters: () => void
    mode: TemplateRowMode
    /** Ações extras ao lado de "Sincronizar" (ex.: "Novo template" em Configurações). */
    actions?: ReactNode
    /** Estado vazio sem filtros (descrição e ação opcional). */
    empty: { description: string; actionLabel?: string; onAction?: () => void }
    /** Esconde o filtro de status (listas só de aprovados). */
    showStatusFilter?: boolean
    /** Modo seleção: com um template escolhido, mostra só ele (sem filtros) até desfazer a escolha. */
    onlySelected?: boolean
    /** Linha de sincronização ("Sincronizado…" + "Sincronizar") e aviso de falha; `false` na campanha. */
    showSync?: boolean
    "aria-label"?: string
}

/**
 * Lista de templates da WABA do número da empresa (Configurações › WhatsApp › Templates, etapa
 * WhatsApp da campanha e Nova conversa): sincronização, avisos, filtros (padrão das listas) e linhas
 * em modo gerenciar ou selecionar. Os dados vêm de quem usa (cada tela tem a sua rota e permissão).
 * Empresa sem número (`registrationId` vazio ou 409 `WHATSAPP_NOT_CONFIGURED`): o aviso "não configurado".
 */
export function TemplateList({
    data,
    isLoading,
    isError,
    error,
    onRetry,
    onSync,
    syncing = false,
    filters,
    onFiltersChange,
    onClearFilters,
    mode,
    actions,
    empty,
    showStatusFilter = true,
    onlySelected = false,
    showSync = true,
    "aria-label": ariaLabel = "Templates do número",
}: TemplateListProps) {
    const selectedId = mode.kind === "select" ? mode.selectedId : null
    const pinned = onlySelected && selectedId ? data?.templates.find((template) => template.templateId === selectedId) : undefined
    const filtered = useMemo(
        () =>
            (data?.templates ?? []).filter(
                (template) =>
                    matchesSearch(template, filters.busca) &&
                    (filters.status.length === 0 || filters.status.includes(template.status)) &&
                    (filters.categoria.length === 0 || filters.categoria.includes(template.category)),
            ),
        [data, filters],
    )
    const templates = pinned ? [pinned] : filtered
    const hasFilters = filters.busca !== "" || filters.status.length > 0 || filters.categoria.length > 0

    if ((data && !data.registrationId) || (isError && apiErrorCode(error) === WHATSAPP_NOT_CONFIGURED)) return <WhatsAppNotConfiguredNotice />

    return (
        <div className="space-y-3">
            {showSync && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                        {data?.lastSyncedAt
                            ? `Sincronizado com a Meta ${formatDistanceToNow(new Date(data.lastSyncedAt), { addSuffix: true, locale: ptBR })}.`
                            : "Mensagens pré-aprovadas pela Meta para iniciar conversas e campanhas."}
                    </p>
                    <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={onSync} disabled={!onSync || syncing || isLoading}>
                            <RefreshCw className={syncing ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} aria-hidden /> Sincronizar
                        </Button>
                        {actions}
                    </div>
                </div>
            )}

            {/* Sem "Sincronizar" o aviso não tem ação possível: só aparece onde se pode sincronizar. */}
            {showSync && data?.syncError && (
                <p className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100" role="status">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    A Meta não respondeu na última sincronização; a lista pode estar desatualizada. ({data.syncError})
                </p>
            )}

            <AnimatePresence initial={false}>
                {!pinned && (
                    <motion.div key="filters" {...collapse}>
                        <TemplateFilters values={filters} onChange={onFiltersChange} onClear={onClearFilters} total={templates.length} showStatus={showStatusFilter} />
                    </motion.div>
                )}
            </AnimatePresence>

            {isLoading ? (
                <div className="space-y-2" aria-busy="true">
                    {Array.from({ length: 4 }, (_, i) => (
                        <Skeleton key={i} className="h-14 w-full" />
                    ))}
                </div>
            ) : isError || !data ? (
                <ErrorState title="Não foi possível carregar os templates" description={apiErrorMessage(error, "Verifique a conexão e tente novamente.")} onRetry={onRetry} />
            ) : templates.length === 0 ? (
                hasFilters ? (
                    <EmptyState icon={FileText} title="Nenhum template encontrado" description="Nenhum template corresponde aos filtros." actionLabel="Limpar filtros" onAction={onClearFilters} />
                ) : (
                    <EmptyState icon={FileText} title="Este número ainda não tem templates" description={empty.description} {...(empty.actionLabel && empty.onAction ? { actionLabel: empty.actionLabel, onAction: empty.onAction } : {})} />
                )
            ) : (
                <ul className="divide-y overflow-hidden rounded-md border" aria-label={ariaLabel}>
                    <AnimatePresence initial={false}>
                        {templates.map((template) => (
                            <TemplateRow key={template.templateId} template={template} mode={mode} />
                        ))}
                    </AnimatePresence>
                </ul>
            )}
        </div>
    )
}
