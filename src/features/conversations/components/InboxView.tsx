"use client"

import { useCallback, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ListChecks, MessagesSquare } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { useCompanyBranches, useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { DEFAULT_CONVERSATION_FILTERS, useConversations } from "../hooks/useConversations"
import { useConversationListRealtime } from "../hooks/useConversationListRealtime"
import { useBolsaoCount } from "../hooks/useBolsaoCount"
import { useConversationSelection } from "../hooks/useConversationSelection"
import { useClientPanelLayout } from "../hooks/useClientPanelLayout"
import { useInboxHistory } from "../hooks/useInboxHistory"
import { ConversationBulkBar } from "./ConversationBulkBar"
import { CONVERSATION_FILTER_SCHEMA, ConversationFilters } from "./ConversationFilters"
import { ConversationList } from "./ConversationList"
import { ConversationView } from "./ConversationView"
import { NewConversationButton } from "./new-conversation/NewConversationButton"
import { useWhatsAppNumberOptions } from "@/features/whatsapp/numbers/hooks/useWhatsAppNumberOptions"

interface Selection {
    conversa: string
    /** Painel do cliente aberto. */
    painel: "" | "cliente"
}
const SELECTION_DEFAULTS: Selection = { conversa: "", painel: "" }
const SELECTION_SCHEMA: UrlFilterSchema<Selection> = { conversa: urlFilterCodecs.string(), painel: urlFilterCodecs.string(["", "cliente"] as const) }

/**
 * Atendimento no formato WhatsApp Web: lista à esquerda, conversa à direita. A conversa
 * aberta e os filtros ficam na URL (`?conversa={id}` é o link profundo do funil e da ficha).
 * Com `&painel=cliente` em tela larga, a lista recolhe e o painel do cliente abre à direita da
 * conversa.
 */
export function InboxView() {
    const reduceMotion = useReducedMotion()
    const { escoposRestritos, can } = usePermissions()
    const [urlFilters, setFilters] = useUrlFilters(DEFAULT_CONVERSATION_FILTERS, CONVERSATION_FILTER_SCHEMA)
    const canBolsao = can("conversations.bolsao")
    // Sem a permissão, um link com `filtro=bolsao` cai em "Todas" (o chip nem aparece).
    const filters = useMemo(() => (urlFilters.filtro === "bolsao" && !canBolsao ? { ...urlFilters, filtro: "todas" as const } : urlFilters), [urlFilters, canBolsao])
    // O contador acompanha o filtro de cidade só com o chip Bolsão ativo (issue #245).
    const bolsaoCount = useBolsaoCount(filters.filial, filters.filtro === "bolsao" ? filters.cidade : [], canBolsao)
    const [selection, setSelection] = useUrlFilters(SELECTION_DEFAULTS, SELECTION_SCHEMA)
    const showScopeFilters = !escoposRestritos.includes("carteira")
    const branches = useCompanyBranches("conversations")
    const members = useCompanyMembers(showScopeFilters)
    const list = useConversations(filters)
    useConversationListRealtime()
    // Atribuir/transferir em lote: modo "Selecionar" com barra fixa no rodapé.
    const canAssign = can("conversations.assign")
    const bulkSelection = useConversationSelection(filters)
    // Filtro por número de WhatsApp (ZC-37): todos os números, inclusive os desativados (as conversas deles continuam).
    const numbers = useWhatsAppNumberOptions({ todos: true })

    const items = useMemo(() => list.data?.pages.flatMap((page) => page.items) ?? [], [list.data])
    const names = useMemo(() => new Map(items.map((item) => [item.id, item.nome])), [items])
    const activeId = selection.conversa || null
    const panelOpen = Boolean(activeId) && selection.painel === "cliente"
    const rootRef = useRef<HTMLDivElement>(null)
    const { docked, size: panelSize } = useClientPanelLayout(rootRef, panelOpen)
    // Lista recolhida só com o painel em coluna; no modal a tela não muda.
    // E só com a conversa aberta de fato: carregando ou em erro não há cabeçalho para fechar o painel.
    const [readyId, setReadyId] = useState<string | null>(null)
    const onReadyChange = useCallback((id: string, ready: boolean) => setReadyId((current) => (ready ? id : current === id ? null : current)), [])
    const listCollapsed = panelOpen && docked === true && readyId === activeId
    // Trocar de conversa (ex.: vínculo que mesclou) mantém o painel aberto, agora com o novo cliente.
    const select = useCallback((id: string) => setSelection((current) => ({ ...current, conversa: id })), [setSelection])
    const setPanelOpen = useCallback((open: boolean) => setSelection((current) => ({ ...current, painel: open ? "cliente" : "" })), [setSelection])
    const close = useCallback(() => setSelection(SELECTION_DEFAULTS), [setSelection])
    // Celular: abrir pela lista entra no histórico e o voltar do aparelho volta para a lista (ZC-59).
    const { open, back } = useInboxHistory({ activeId, select, close })
    const { fetchNextPage } = list
    const loadMore = useCallback(() => void fetchNextPage(), [fetchNextPage])
    const filtered = filters.busca !== "" || filters.filtro !== "todas" || filters.filial.length > 0 || filters.responsavel.length > 0 || filters.numero.length > 0 || filters.agente !== "" || filters.minhas !== ""

    return (
        <div ref={rootRef} className="flex h-full min-h-0 overflow-hidden border-wa-border bg-wa-in md:rounded-lg md:border">
            <motion.aside
                className={cn("flex min-h-0 flex-1 overflow-hidden md:flex-none md:shrink-0", activeId && "hidden md:flex", !listCollapsed && "border-r border-wa-border")}
                initial={false}
                animate={{ width: listCollapsed ? 0 : "auto", opacity: listCollapsed ? 0 : 1 }}
                transition={{ duration: reduceMotion ? 0 : 0.22, ease: "easeOut" }}
                inert={listCollapsed}
                aria-hidden={listCollapsed || undefined}
                data-collapsed={listCollapsed || undefined}
                aria-label="Conversas"
            >
            <div className="flex h-full min-h-0 w-full flex-col md:w-[340px] lg:w-[380px]">
                <ConversationFilters
                    values={filters}
                    onChange={setFilters}
                    branches={branches.data ?? []}
                    members={members.data ?? []}
                    showScopeFilters={showScopeFilters}
                    bolsao={{ visible: canBolsao, total: bolsaoCount.data?.total ?? null, cidades: bolsaoCount.data?.cidades ?? [] }}
                    showAgentFilter
                    numbers={numbers.data ?? []}
                    action={
                        <>
                            {canAssign && (
                                <Button
                                    size="icon"
                                    variant={bulkSelection.active ? "default" : "ghost"}
                                    className={cn("h-9 w-9 shrink-0", !bulkSelection.active && "text-wa-icon")}
                                    aria-pressed={bulkSelection.active}
                                    aria-label={bulkSelection.active ? "Sair da seleção" : "Selecionar conversas"}
                                    title={bulkSelection.active ? "Sair da seleção" : "Selecionar conversas para atribuir ou transferir"}
                                    onClick={() => (bulkSelection.active ? bulkSelection.exit() : bulkSelection.setActive(true))}
                                >
                                    <ListChecks />
                                </Button>
                            )}
                            <NewConversationButton />
                        </>
                    }
                />
                <ConversationList
                    items={items}
                    activeId={activeId}
                    onSelect={open}
                    isLoading={list.isLoading}
                    isError={list.isError}
                    onRetry={() => void list.refetch()}
                    hasMore={list.hasNextPage}
                    loadingMore={list.isFetchingNextPage}
                    onLoadMore={loadMore}
                    filtered={filtered}
                    bolsao={filters.filtro === "bolsao"}
                    minhas={filters.minhas === "1"}
                    selection={canAssign && bulkSelection.active ? { selected: bulkSelection.selected, onToggle: bulkSelection.toggle } : null}
                />
            </div>
            </motion.aside>
            {/* Fixa no rodapé, cobriria o compositor: some com a lista recolhida (a seleção fica guardada). */}
            {canAssign && !listCollapsed && (
                <ConversationBulkBar ids={bulkSelection.ids} names={names} onSelectAll={() => void bulkSelection.selectAll()} loadingAll={bulkSelection.loadingAll} onClear={bulkSelection.clear} onDone={bulkSelection.exit} />
            )}
            <section className={cn("min-h-0 min-w-0 flex-1", !activeId && "hidden md:block")} aria-label="Conversa aberta">
                <AnimatePresence mode="wait" initial={false}>
                    {activeId ? (
                        <motion.div
                            key={activeId}
                            className="h-full"
                            initial={{ opacity: 0, x: reduceMotion ? 0 : 16 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: reduceMotion ? 0 : -8 }}
                            transition={{ duration: 0.2, ease: "easeOut" }}
                        >
                            <ConversationView conversationId={activeId} onBack={back} onSelect={select} panelOpen={panelOpen} onPanelOpenChange={setPanelOpen} docked={docked} panelSize={panelSize} onReadyChange={onReadyChange} />
                        </motion.div>
                    ) : (
                        <motion.div key="vazio" className="wa-chat-bg flex h-full flex-col items-center justify-center gap-3 px-6 text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                            <MessagesSquare className="h-12 w-12 text-wa-icon" aria-hidden />
                            <p className="text-base font-medium text-wa-text">Selecione uma conversa</p>
                            <p className="max-w-sm text-sm text-wa-muted">Escolha uma conversa na lista para ver as mensagens, assumir o atendimento e responder o cliente.</p>
                        </motion.div>
                    )}
                </AnimatePresence>
            </section>
        </div>
    )
}
