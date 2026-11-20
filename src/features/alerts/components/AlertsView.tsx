"use client"

import { useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { fadeUp } from "@/components/motion/presets"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useSelection } from "@/features/portfolios/hooks/useSelection"
import { BellOff } from "lucide-react"
import { apiErrorMessage } from "@/lib/api"
import { ALERT_EMPTY_STATES, ALERT_MESSAGES } from "../constants"
import { useAlertDetail, useAlertList, useAlertSummary, useBulkIgnoreAlerts, useCloseAlert } from "../hooks/useAlerts"
import { useAlertsUrlState } from "../hooks/useAlertsUrlState"
import { bulkIgnoreTarget, selectionTarget } from "../utils/alert-display"
import { AlertDetail } from "./AlertDetail"
import { AlertList } from "./AlertList"
import { AlertListBulkBar, AlertListSelectionFooter, type BulkIgnoreMode } from "./AlertListBulkBar"
import { BulkIgnoreDialog } from "./BulkIgnoreDialog"
import { AlertsFilters } from "./AlertsFilters"
import { IgnoreAlertDialog } from "./IgnoreAlertDialog"

const motionProps = { variants: fadeUp, initial: "hidden", animate: "visible", exit: "exit" } as const

/**
 * No desktop a tela cabe na janela, sem rolar a página: lista e detalhe rolam por dentro. Os 24rem são
 * o que fica acima e abaixo: barra do topo (4), respiro da área (3), trilha (2,25), título (4), abas e
 * filtros (4), espaços (2) e o rodapé (4,5). Mudou o cabeçalho ou o rodapé, revise a conta.
 */
const FIT_WINDOW = "lg:h-[calc(100dvh-24rem)] lg:min-h-[22rem] lg:flex-nowrap lg:items-stretch"

/**
 * Tela Alertas (#166): abas e filtros na URL, lista com rolagem infinita à esquerda e o detalhe do
 * alerta escolhido à direita. No desktop cabe na janela: lista e detalhe rolam por dentro.
 */
export function AlertsView() {
    const slug = useCompanySlug()
    const { can, escoposRestritos, simulacao } = usePermissions()
    const canAct = can("alerts.resolve")
    // Quem vê a Equipe vem do servidor (resumo do sino); até chegar, a carteira sem restrição.
    const canSeeTeam = useAlertSummary().data?.podeVerEquipe ?? !escoposRestritos.includes("carteira")
    const { state, setState } = useAlertsUrlState(canSeeTeam)
    const list = useAlertList({ aba: state.aba, visao: state.visao, ...(state.tipo ? { tipo: state.tipo } : {}), ...(state.responsavel ? { responsavel: state.responsavel } : {}) })
    const close = useCloseAlert()
    const [ignoring, setIgnoring] = useState<{ id: string; titulo: string } | null>(null)
    const bulk = useBulkIgnoreAlerts()
    const [bulkMode, setBulkMode] = useState<BulkIgnoreMode | null>(null)

    const pages = list.data?.pages ?? []
    const first = pages[0]
    const items = pages.flatMap((page) => page.itens)
    const inList = items.find((item) => item.id === state.alerta)
    // Alerta do link (sino) fora das páginas carregadas: busca o detalhe.
    const detail = useAlertDetail(state.alerta || null, Boolean(state.alerta) && !inList && !list.isLoading)
    const selected = inList ?? detail.data ?? items[0] ?? null
    const empty = ALERT_EMPTY_STATES[state.aba]
    // Ignorar em lote (#287), os filtrados ou os marcados: nunca no "visualizar como" (o servidor também recusa).
    const canBulk = can("alerts.bulk_ignore") && !simulacao
    const selectable = canBulk && state.aba === "abertos"
    const selection = useSelection(selectable ? items.map((item) => item.id) : [])
    // Só os marcados ainda na lista: o que fechou (aqui ou em tempo real) sai sozinho da seleção.
    const checked = selectable ? items.filter((item) => selection.selected.has(item.id)) : []
    const target = bulkIgnoreTarget({ ...state, canBulk, abertos: first?.contagem.abertos ?? 0, responsaveis: first?.responsaveis ?? [] })
    const openBulk = (mode: BulkIgnoreMode) => {
        bulk.reset()
        setBulkMode(mode)
    }
    const dialogTarget = bulkMode === "selecao" ? selectionTarget(checked) : bulkMode === "filtro" ? target : null

    // Fechar um alerta aberto tira ele da lista: a seleção passa já ao vizinho (o de baixo, ou o de cima),
    // em vez de pular para o primeiro e depois voltar ao alerta fechado.
    const closeAlert = (input: Parameters<typeof close.mutate>[0]) => {
        if (state.aba === "abertos") {
            const index = items.findIndex((item) => item.id === input.id)
            const next = index >= 0 ? (items[index + 1] ?? items[index - 1]) : undefined
            setState({ alerta: next?.id ?? "" })
        }
        close.mutate(input)
    }

    return (
        <div className="flex flex-col gap-200">
            <PageHeader
                title={PAGE_TITLES.alerts}
                description="O que precisa da sua atenção. Um alerta fecha sozinho quando o problema é resolvido."
                actions={
                    can("settings.alerts.view") ? (
                        <Button asChild iconBefore="sliders-horizontal">
                            <Link href={`/${slug}/configuracoes?secao=alertas`}>Configurar alertas</Link>
                        </Button>
                    ) : undefined
                }
            />
            <AlertsFilters
                aba={state.aba}
                visao={state.visao}
                tipo={state.tipo}
                responsavel={state.responsavel}
                canSeeTeam={canSeeTeam}
                contagem={first?.contagem}
                responsaveis={first?.responsaveis ?? []}
                onChange={(next) => {
                    selection.clear()
                    setState(next)
                }}
            />
            <AnimatePresence mode="wait" initial={false}>
                {list.isLoading ? (
                    <motion.div key="loading" {...motionProps} className="flex flex-col gap-100" aria-busy="true" aria-label="Carregando alertas">
                        <Skeleton shape="rect" height="4rem" />
                        <Skeleton shape="rect" height="4rem" />
                        <Skeleton shape="rect" height="4rem" />
                    </motion.div>
                ) : list.isError ? (
                    <motion.div key="error" {...motionProps}>
                        <ErrorState title={ALERT_MESSAGES.loadFailed} description="Verifique a conexão e tente de novo." onRetry={() => void list.refetch()} />
                    </motion.div>
                ) : !items.length && !selected ? (
                    <motion.div key={`empty-${state.aba}`} {...motionProps}>
                        <EmptyState icon={BellOff} title={empty.titulo} description={empty.descricao} />
                    </motion.div>
                ) : (
                    <motion.div key="content" {...motionProps} className={`flex flex-wrap items-start gap-200 ${FIT_WINDOW}`}>
                        <Card className="min-w-0 flex-[1_1_22rem] gap-0 overflow-hidden p-0 lg:h-full lg:max-w-[28rem]">
                            <AlertListBulkBar
                                visible={selectable && items.length > 0}
                                target={target}
                                selectedCount={checked.length}
                                allState={selection.allState === "mixed" ? "indeterminate" : selection.allState}
                                onToggleAll={selection.toggleAll}
                                onClear={selection.clear}
                                onIgnore={openBulk}
                            />
                            {items.length ? (
                                <AlertList
                                    alerts={items}
                                    selectedId={selected?.id ?? null}
                                    onSelect={(id) => setState({ alerta: id })}
                                    hasMore={Boolean(list.hasNextPage)}
                                    isFetchingMore={list.isFetchingNextPage}
                                    onLoadMore={() => void list.fetchNextPage()}
                                    {...(selectable ? { checkedIds: selection.selected, onToggle: selection.toggle } : {})}
                                />
                            ) : (
                                <EmptyState icon={BellOff} title={empty.titulo} description={empty.descricao} className="py-8" />
                            )}
                            <AlertListSelectionFooter selectedCount={checked.length} onIgnore={() => openBulk("selecao")} />
                        </Card>
                        {selected && (
                            // O cartão fica montado; só o conteúdo troca, num esmaecer curto (sem sumir nem deslizar).
                            <div className="min-w-0 flex-[999_1_26rem] lg:h-full">
                                <Card className="gap-0 p-0 lg:h-full lg:overflow-y-auto">
                                    <motion.div key={selected.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}>
                                        <AlertDetail
                                            alert={selected}
                                            canAct={canAct}
                                            busy={close.isPending}
                                            onResolve={() => closeAlert({ id: selected.id, acao: "resolve" })}
                                            onIgnore={() => setIgnoring({ id: selected.id, titulo: selected.titulo })}
                                        />
                                    </motion.div>
                                </Card>
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
            <BulkIgnoreDialog
                target={dialogTarget}
                pending={bulk.isPending}
                error={bulk.error ? apiErrorMessage(bulk.error, ALERT_MESSAGES.bulkIgnoreFailed) : null}
                onOpenChange={(open) => !open && setBulkMode(null)}
                onConfirm={(data) =>
                    dialogTarget &&
                    bulk.mutate(
                        bulkMode === "selecao"
                            ? { visao: state.visao, ids: checked.map((item) => item.id), ...data }
                            : { visao: state.visao, tipo: dialogTarget.tipo, ...(state.visao === "equipe" && state.responsavel ? { responsavel: state.responsavel } : {}), ...data },
                        {
                            onSuccess: () => {
                                setBulkMode(null)
                                selection.clear()
                                setState({ alerta: "" })
                            },
                        },
                    )
                }
            />
            <IgnoreAlertDialog alert={ignoring} onOpenChange={(open) => !open && setIgnoring(null)} onConfirm={(id, values) => closeAlert({ id, acao: "ignore", data: values })} />
        </div>
    )
}
