"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/zaturno/button"
import { Modal, footerClasses } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { TextArea } from "@/components/zaturno/textarea"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Field } from "@/components/crm/field"
import { cn } from "@/lib/zaturno/utils"
import { MOVE_JUSTIFICATION_MAX } from "../../constants"
import { cancelsQuotesOnMove, kanbanColumns, labelOf, type FunnelBoardDto, type FunnelColumnDto } from "../../board"
import { useBulkLeadAction, useBulkPreview } from "../../hooks/useFunnelBulk"
import { useDeleteFunnelColumn } from "../../hooks/useFunnelColumnMutations"
import { BulkResultDialog } from "../list/BulkResultDialog"
import type { BulkResultDto } from "../../types"

const number = (value: number) => value.toLocaleString("pt-BR")

interface DeleteFunnelColumnDialogProps {
    board: FunnelBoardDto
    column: FunnelColumnDto | null
    onClose: () => void
}

/**
 * Excluir coluna do funil (ZC-29). Coluna vazia: confirmação simples. Coluna com leads: o servidor
 * recusa (409 `COLUMN_NOT_EMPTY`); aqui a pessoa escolhe a coluna de destino e os leads são movidos
 * com as MESMAS regras da ação em lote (justificativa e cancelamento de cotações) antes da exclusão.
 * Quem ficar de fora aparece no resumo, e a coluna continua existindo.
 */
export function DeleteFunnelColumnDialog({ board, column, onClose }: DeleteFunnelColumnDialogProps) {
    const [result, setResult] = useState<BulkResultDto | null>(null)
    return (
        <>
            {column && <DeleteInner board={board} column={column} onClose={onClose} onSkipped={(data) => setResult(data)} />}
            <BulkResultDialog result={result ? { kind: "mover", data: result } : null} onClose={() => setResult(null)} />
        </>
    )
}

function DeleteInner({ board, column, onClose, onSkipped }: { board: FunnelBoardDto; column: FunnelColumnDto; onClose: () => void; onSkipped: (data: BulkResultDto) => void }) {
    const remove = useDeleteFunnelColumn()
    const bulk = useBulkLeadAction()
    const preview = useBulkPreview()
    const [destino, setDestino] = useState("")
    const [justificativa, setJustificativa] = useState("")
    const [total, setTotal] = useState<number | null>(null)
    const [comCotacao, setComCotacao] = useState(0)
    const selection = { tipo: "filtro" as const, filtros: { etapa: [column.key] } }

    // Quantos leads estão nesta coluna (no escopo de quem exclui) e quantos têm cotação aberta.
    useEffect(() => {
        preview.mutate(selection, {
            onSuccess: (data) => {
                setTotal(data.total)
                setComCotacao(data.comCotacaoAberta)
            },
            onError: () => setTotal(null),
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps -- a seleção é derivada da coluna.
    }, [column.key])

    const destinations = kanbanColumns(board).filter((item) => item.key !== column.key && item.tipo === "andamento")
    const pending = remove.isPending || bulk.isPending

    if (total === 0) {
        return (
            <ConfirmDialog
                open
                title={`Excluir ${column.nome}?`}
                description="A coluna está vazia e some do quadro. O quadro pode ser restaurado ao padrão depois, mas a coluna criada por você não volta."
                confirmLabel="Excluir coluna"
                appearance="danger"
                onConfirm={async () => {
                    await remove.mutateAsync(column.key)
                    onClose()
                }}
                onOpenChange={(open) => !open && onClose()}
            />
        )
    }

    const cancels = destino ? cancelsQuotesOnMove(board, column.key, destino) : false
    const moveAndDelete = () => {
        if (!destino) return
        bulk.mutate(
            { acao: "mover", selecao: selection, etapa: destino, justificativa: justificativa.trim() || null, cancelarCotacoes: cancels },
            {
                onSuccess: async (data) => {
                    if (data.ignorados.length > 0) {
                        onClose()
                        onSkipped(data)
                        return
                    }
                    await remove.mutateAsync(column.key, { onSuccess: onClose })
                },
            },
        )
    }

    return (
        <Modal
            open
            onOpenChange={(open) => !open && !pending && onClose()}
            icon="trash-2"
            isDanger
            title={`Excluir ${column.nome}?`}
            description={
                total === null
                    ? "Esta coluna ainda tem leads. Para excluí-la, mova os leads para outra coluna."
                    : `${number(total)} ${total === 1 ? "lead está" : "leads estão"} nesta coluna. Escolha para onde movê-${total === 1 ? "lo" : "los"} antes de excluir.`
            }
        >
            <div className="space-y-4">
                <Field id="coluna-destino" label="Mover os leads para" required>
                    <Select
                        id="coluna-destino"
                        label="Mover os leads para"
                        isLabelHidden
                        value={destino}
                        onValueChange={setDestino}
                        placeholder="Escolha a coluna"
                        options={destinations.map((item) => ({ value: item.key, label: item.nome }))}
                    />
                </Field>
                {cancels && comCotacao > 0 && (
                    <p className="rounded-md border border-warning bg-warning/10 p-3 text-xs">
                        {comCotacao === 1 ? "1 cotação aberta será cancelada" : `${number(comCotacao)} cotações abertas serão canceladas`} ao mover para {labelOf(board, destino)}.
                    </p>
                )}
                <TextArea
                    id="coluna-justificativa"
                    label="Justificativa do movimento"
                    rows={3}
                    maxLength={MOVE_JUSTIFICATION_MAX}
                    showCount
                    placeholder="Opcional: o motivo do movimento em lote"
                    helperText="O servidor exige a justificativa nos leads cujo movimento foge da categorização automática; sem ela, eles ficam na coluna e aparecem no resumo."
                    value={justificativa}
                    onChange={(event) => setJustificativa(event.target.value)}
                />
                <div className={cn(footerClasses, "sticky bottom-0 border-t border-default bg-surface")}>
                    <Button onClick={onClose} disabled={pending}>
                        Cancelar
                    </Button>
                    <Button appearance="primary" isLoading={pending} disabled={!destino || total === null} onClick={moveAndDelete}>
                        Mover e excluir
                    </Button>
                </div>
            </div>
        </Modal>
    )
}
