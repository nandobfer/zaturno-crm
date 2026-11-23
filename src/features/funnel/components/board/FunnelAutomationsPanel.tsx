"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { IconButton } from "@/components/zaturno/button"
import { Select } from "@/components/zaturno/select"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Modal } from "@/components/zaturno/modal"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { DEBUG_DIALOG_MEDIA_QUERY } from "@/features/integrations/components/detail/debug-toggle-context"
import { LOST_STAGE, OPT_OUT_STAGE, SALE_STAGE, kanbanColumns, labelOf, type FunnelAutomations, type FunnelBoardDto } from "../../board"
import { useRestoreFunnelBoard, useUpdateFunnelAutomations } from "../../hooks/useFunnelColumnMutations"

const DISABLED = "__desligada__"

interface FunnelAutomationsPanelProps {
    board: FunnelBoardDto
    open: boolean
    onClose: () => void
    /** `id` do painel, alvo do `aria-controls` do botão que abre. */
    panelId: string
}

/**
 * Automações do funil (ZC-29), abertas pelo botão da barra do kanban: em telas largas é uma coluna
 * fixa à direita, SEM overlay — a pessoa continua mexendo no kanban (padrão do `LogsPanel` das
 * integrações); abaixo de `xl`, abre na janela. Cada mudança salva na hora e o kanban reflete.
 */
export function FunnelAutomationsPanel({ board, open, onClose, panelId }: FunnelAutomationsPanelProps) {
    const narrow = useMediaQuery(DEBUG_DIALOG_MEDIA_QUERY)
    const content = <AutomationsForm board={board} />
    if (narrow) {
        return (
            <Modal open={open && narrow === true} onOpenChange={(next) => !next && onClose()} title="Automações do funil" icon="funnel" size="md" description="Para onde o lead vai sozinho em cada momento do atendimento.">
                {content}
            </Modal>
        )
    }
    return (
        <AnimatePresence>
            {open && (
                <motion.aside
                    key="automacoes"
                    id={panelId}
                    initial={{ opacity: 0, x: 32 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 32 }}
                    transition={{ type: "spring", stiffness: 260, damping: 28 }}
                    className="sticky top-0 w-[320px] shrink-0"
                    data-testid="funnel-automations-panel"
                >
                    <Card
                        title="Automações do funil"
                        icon={<span aria-hidden>⚙</span>}
                        headingLevel={3}
                        description="Para onde o lead vai sozinho em cada momento do atendimento."
                        actions={<IconButton icon="x" label="Fechar as automações" size="sm" onClick={onClose} />}
                    >
                        {content}
                    </Card>
                </motion.aside>
            )}
        </AnimatePresence>
    )
}

function AutomationsForm({ board }: { board: FunnelBoardDto }) {
    const update = useUpdateFunnelAutomations()
    const restore = useRestoreFunnelBoard()
    const [restoring, setRestoring] = useState(false)
    const stages = kanbanColumns(board).filter((column) => column.tipo === "andamento")
    const options = stages.map((column) => ({ value: column.key, label: column.nome }))
    const optionalOptions = [{ value: DISABLED, label: "Desligada" }, ...options]
    const save = (patch: Partial<FunnelAutomations>) => update.mutate({ ...board.automacoes, ...patch })

    return (
        <div className="space-y-3">
            <Select
                id="automacao-entrada"
                label="Mensagem de número desconhecido e envio de campanha entram em"
                value={board.automacoes.entrada}
                onValueChange={(entrada) => save({ entrada })}
                options={options}
                disabled={update.isPending}
                helperText="Obrigatória: é por aqui que todo lead novo entra no funil."
            />
            <Select
                id="automacao-resposta"
                label="Quando o cliente responde, vai para"
                value={board.automacoes.resposta ?? DISABLED}
                onValueChange={(resposta) => save({ resposta: resposta === DISABLED ? null : resposta })}
                options={optionalOptions}
                disabled={update.isPending}
                helperText="Só avança na ordem do kanban e nunca converte."
            />
            <Select
                id="automacao-primeira-cotacao"
                label="Ao criar a primeira cotação, vai para"
                value={board.automacoes.primeiraCotacao ?? DISABLED}
                onValueChange={(primeiraCotacao) => save({ primeiraCotacao: primeiraCotacao === DISABLED ? null : primeiraCotacao })}
                options={optionalOptions}
                disabled={update.isPending}
                helperText="Vale só para leads na coluna de entrada ou na da resposta."
            />
            <div className="space-y-1 rounded-md border border-default bg-neutral/40 p-3 text-xs text-subtle">
                <p className="font-bold text-default">Papéis fixos</p>
                <p>
                    Venda: <b className="font-semibold text-default">{labelOf(board, SALE_STAGE)}</b> · Perdido: <b className="font-semibold text-default">{labelOf(board, LOST_STAGE)}</b> · Opt-out:{" "}
                    <b className="font-semibold text-default">{labelOf(board, OPT_OUT_STAGE)}</b>
                </p>
                <p>Estas colunas podem ser renomeadas e reordenadas, mas não excluídas: os fluxos de conversão, perda e opt-out dependem delas.</p>
            </div>
            <Button appearance="subtle" size="sm" className="w-full justify-start text-xs" onClick={() => setRestoring(true)} disabled={restore.isPending}>
                Restaurar padrão do funil
            </Button>
            <ConfirmDialog
                open={restoring}
                onOpenChange={setRestoring}
                title="Restaurar o funil ao padrão?"
                description="As colunas de fábrica voltam com nome, cor, ícone, descrição e regras originais, na ordem original, e as automações voltam ao padrão. As colunas criadas por você continuam, no fim do kanban."
                confirmLabel="Restaurar padrão"
                appearance="primary"
                onConfirm={async () => {
                    await restore.mutateAsync()
                }}
            />
        </div>
    )
}
