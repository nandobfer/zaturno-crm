"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ChevronRight, Plus, TriangleAlert } from "lucide-react"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { OptionTabs } from "@/components/crm/option-tabs"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { formatLegalDateTime } from "@/features/legal/utils/format"
import { useGuidesList, type GuideSituation } from "@/features/guides/hooks/useGuidesAdmin"
import { NewGuideDialog } from "./NewGuideDialog"

const FILTERS: { value: GuideSituation; label: string }[] = [
    { value: "todos", label: "Todos" },
    { value: "ativos", label: "Ativos" },
    { value: "inativos", label: "Inativos" },
    { value: "arquivados", label: "Arquivados" },
]

interface GuidesListProps {
    situacao: GuideSituation
    onSituacao: (situacao: GuideSituation) => void
    canEdit: boolean
    onOpen: (id: string) => void
}

/** Lista dos guias (ZC-24): tela, título, ativo, versão vigente, publicação e o aviso de elemento não encontrado. */
export function GuidesList({ situacao, onSituacao, canEdit, onOpen }: GuidesListProps) {
    const query = useGuidesList(situacao)
    const [creating, setCreating] = useState(false)
    const guides = query.data?.guias ?? []

    return (
        <Card
            title="Guias de primeiros passos"
            description="Cada tela pode ter um guia, falado pelo agente assistente na primeira visita de cada pessoa, com os elementos realçados."
            actions={
                canEdit ? (
                    <Button type="button" appearance="primary" size="sm" iconBefore={Plus} onClick={() => setCreating(true)}>
                        Novo guia
                    </Button>
                ) : undefined
            }
        >
            <div className="flex flex-col gap-200">
                {query.data?.aviso && <Alert appearance="warning" title="Guias de fábrica">{query.data.aviso}</Alert>}
                <OptionTabs options={FILTERS} value={situacao} onChange={onSituacao} aria-label="Situação dos guias" size="sm" />
                <AnimatePresence mode="wait" initial={false}>
                    {query.isLoading ? (
                        <motion.div key="loading" className="space-y-100">
                            <Skeleton shape="rect" height="3rem" />
                            <Skeleton shape="rect" height="3rem" />
                        </motion.div>
                    ) : query.isError ? (
                        <motion.div key="error">
                            <ErrorState title="Não foi possível carregar os guias" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                        </motion.div>
                    ) : guides.length === 0 ? (
                        <motion.div key="empty">
                            <EmptyState
                                size="sm"
                                icon="file-text"
                                title="Nenhum guia aqui"
                                description={canEdit ? "Crie um guia escolhendo a tela." : "Nenhum guia nesta situação."}
                                action={
                                    canEdit ? (
                                        <Button type="button" size="sm" iconBefore={Plus} onClick={() => setCreating(true)}>
                                            Novo guia
                                        </Button>
                                    ) : undefined
                                }
                            />
                        </motion.div>
                    ) : (
                        <motion.ul key={`lista-${situacao}`} className="divide-y divide-default rounded-100 border border-default" aria-label="Guias" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                            {guides.map((guide) => (
                                <motion.li key={guide.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                                    <button type="button" onClick={() => onOpen(guide.id)} className="flex w-full items-center gap-150 px-150 py-100 text-left hover:bg-neutral-subtle-hovered focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused">
                                        <span className="flex min-w-0 flex-1 flex-col">
                                            <span className="flex flex-wrap items-center gap-100 text-body font-medium text-default">
                                                {guide.titulo}
                                                {guide.arquivado ? <Lozenge appearance="neutral">Arquivado</Lozenge> : guide.ativo ? <Lozenge appearance="success">Ativo</Lozenge> : <Lozenge appearance="neutral">Inativo</Lozenge>}
                                                {guide.alvosAusentes > 0 && (
                                                    <span className="inline-flex items-center gap-050">
                                                        <TriangleAlert className="h-3 w-3 text-warning" aria-hidden />
                                                        <Lozenge appearance="warning">Elemento não encontrado</Lozenge>
                                                    </span>
                                                )}
                                            </span>
                                            <span className="truncate text-body-small text-subtle">
                                                {guide.rota} · {guide.rotaTitulo}
                                                {guide.versaoAtiva ? ` · versão ${guide.versaoAtiva}` : " · sem versão publicada"}
                                                {guide.publicadoEm ? ` · ${formatLegalDateTime(guide.publicadoEm)}` : ""}
                                                {guide.publicadoPorNome ? ` por ${guide.publicadoPorNome}` : ""}
                                            </span>
                                        </span>
                                        <ChevronRight className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
                                    </button>
                                </motion.li>
                            ))}
                        </motion.ul>
                    )}
                </AnimatePresence>
            </div>
            <NewGuideDialog open={creating} onOpenChange={setCreating} onCreated={onOpen} />
        </Card>
    )
}
