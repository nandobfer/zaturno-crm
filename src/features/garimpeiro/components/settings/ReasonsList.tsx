"use client"

import { useEffect, useRef, useState } from "react"
import { AnimatePresence, LayoutGroup } from "framer-motion"
import { MessageSquareWarning, Plus } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { VirtualStack } from "@/components/crm/virtual-stack"
import { guideTarget } from "@/features/guides/catalog/targets"
import { REASONS_LIST_MAX } from "../../constants"
import { useArchiveReason, useGarimpeiroReasons } from "../../hooks/useGarimpeiro"
import type { GarimpeiroReasonDto } from "../../types"
import { ReasonInlineForm } from "./ReasonInlineForm"
import { ReasonRow } from "./ReasonRow"

/** Liga o formulário de cadastro ao motivo que nasce dele (consolidação animada, ZC-52). */
const DRAFT_LAYOUT_ID = "garimpeiro-reason-draft"
const CONSOLIDATE_MS = 400

type Editing = { kind: "novo" } | { kind: "editar"; id: string } | null

/**
 * Motivos de desqualificação da empresa (ZC-50): a fonte que o agente consulta para não trazer empresas parecidas.
 * Nascem do cadastro manual (formulário inline no topo, ZC-52) ou de uma desqualificação no funil; o texto é editado no
 * lugar da linha. Arquivar tira o motivo do agente, mas não devolve as empresas já barradas (confirmação explícita).
 */
export function ReasonsList({ canEdit }: { canEdit: boolean }) {
    const query = useGarimpeiroReasons()
    const archive = useArchiveReason()
    const [confirm, setConfirm] = useState<GarimpeiroReasonDto | null>(null)
    const [editing, setEditing] = useState<Editing>(null)
    const [baseline, setBaseline] = useState<string[] | null>(null)
    const reasons = query.data ?? []
    const scrollRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        if (editing?.kind === "novo" || !baseline) return
        const timer = setTimeout(() => setBaseline(null), CONSOLIDATE_MS)
        return () => clearTimeout(timer)
    }, [editing, baseline])

    const open = (next: Editing) => {
        setBaseline(next?.kind === "novo" ? reasons.map((item) => item.id) : null)
        setEditing(next)
    }
    const close = () => setEditing(null)
    const creating = editing?.kind === "novo"
    // O motivo em edição fica sempre montado na lista virtualizada: rolar para longe não perde o rascunho nem rouba o foco.
    const editingIndex = editing?.kind === "editar" ? reasons.findIndex((item) => item.id === editing.id) : -1

    return (
        <Card
            icon={<MessageSquareWarning />}
            title="Motivos de desqualificação"
            description="Nascem do cadastro manual ou de uma desqualificação no funil. Nos que vêm do funil, o agente reescreve e une os parecidos; o texto original fica guardado."
            actions={
                canEdit && !creating && query.isSuccess && reasons.length > 0 ? (
                    <Button type="button" size="sm" onClick={() => open({ kind: "novo" })}>
                        <Plus className="size-4" aria-hidden /> Novo motivo
                    </Button>
                ) : undefined
            }
            {...guideTarget("garimpeiro.motivos")}
        >
            <LayoutGroup id="garimpeiro-reasons">
                <AnimatePresence initial={false}>{creating && <ReasonInlineForm key="novo" reason={null} layoutId={DRAFT_LAYOUT_ID} onDone={close} onCancel={close} />}</AnimatePresence>
                {query.isLoading ? (
                    <Skeleton shape="rect" height="8rem" />
                ) : query.isError ? (
                    <ErrorState title="Não foi possível carregar os motivos" onRetry={() => void query.refetch()} />
                ) : reasons.length === 0 ? (
                    creating ? null : (
                        <EmptyState
                            icon="ban"
                            title="Nenhum motivo ainda"
                            description="Cadastre o que não serve como cliente para o agente já começar evitando essas empresas. Os motivos também nascem quando alguém desqualifica um lead garimpado no funil."
                            action={canEdit ? <Button type="button" size="sm" onClick={() => open({ kind: "novo" })}>Novo motivo</Button> : undefined}
                        />
                    )
                ) : (
                    <div className="space-y-2">
                        {reasons.length >= REASONS_LIST_MAX && (
                            <p className="text-xs text-subtle" data-testid="garimpeiro-reasons-cut">
                                Mostrando {REASONS_LIST_MAX} motivos (os ativos primeiro e os mais recentes). Arquive os que não servem mais para ver os demais.
                            </p>
                        )}
                        <div ref={scrollRef} className="max-h-[28rem] overflow-y-auto">
                            <AnimatePresence initial={false}>
                                <VirtualStack
                                    count={reasons.length}
                                    scrollRef={scrollRef}
                                    estimateSize={96}
                                    pinnedIndex={editingIndex >= 0 ? editingIndex : null}
                                    getKey={(index) => reasons[index]!.id}
                                    renderItem={(index) => {
                                        const reason = reasons[index]!
                                        if (editing?.kind === "editar" && editing.id === reason.id) return <ReasonInlineForm reason={reason} onDone={close} onCancel={close} />
                                        return (
                                            <ReasonRow
                                                reason={reason}
                                                canEdit={canEdit}
                                                layoutId={baseline && !baseline.includes(reason.id) ? DRAFT_LAYOUT_ID : undefined}
                                                onEdit={() => open({ kind: "editar", id: reason.id })}
                                                onArchive={() => setConfirm(reason)}
                                            />
                                        )
                                    }}
                                />
                            </AnimatePresence>
                        </div>
                    </div>
                )}
            </LayoutGroup>
            <ConfirmDialog
                open={confirm !== null}
                onOpenChange={(next) => !next && setConfirm(null)}
                title={confirm?.arquivado ? "Reativar o motivo?" : "Arquivar o motivo?"}
                description={confirm?.arquivado ? "O agente volta a evitar empresas parecidas com este motivo." : "O agente deixa de usar este motivo nas próximas execuções. As empresas que ele já barrou continuam barradas."}
                confirmLabel={confirm?.arquivado ? "Reativar" : "Arquivar"}
                onConfirm={() => {
                    if (confirm) archive.mutate({ id: confirm.id, arquivado: !confirm.arquivado })
                    setConfirm(null)
                }}
            />
        </Card>
    )
}
