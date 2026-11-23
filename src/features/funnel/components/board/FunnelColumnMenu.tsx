"use client"

import { ActionMenu, type ActionMenuItem } from "@/components/zaturno/action-menu"
import { guideTarget } from "@/features/guides/catalog/targets"
import { AUTOMATION_LABEL, columnInUse, columnUsage, type FunnelBoardDto, type FunnelColumnDto } from "../../board"

interface FunnelColumnMenuProps {
    board: FunnelBoardDto
    column: FunnelColumnDto
    position: number
    total: number
    onEdit: () => void
    onMove: (direction: -1 | 1) => void
    onDelete: () => void
}

/**
 * Menu da coluna do funil (ZC-29), como o `ColumnMenu` do quadro do Opex: Editar, Mover para a
 * esquerda/direita e Excluir. Excluir fica desabilitado — com o motivo — quando a coluna está em uso
 * (papel de desfecho ou automação apontando para ela).
 */
export function FunnelColumnMenu({ board, column, position, total, onEdit, onMove, onDelete }: FunnelColumnMenuProps) {
    const usage = columnUsage(board, column.key)
    const inUse = columnInUse(board, column.key)
    const reason = usage.papel
        ? "Coluna de desfecho do funil: só pode ser renomeada."
        : usage.automacoes.length
          ? `Usada pela automação ${usage.automacoes.map((name) => AUTOMATION_LABEL[name]).join(", ")}. Troque a coluna da automação antes de excluir.`
          : undefined
    const items: ActionMenuItem[] = [
        { label: "Editar coluna", icon: "pencil", onSelect: onEdit },
        { label: "Mover para a esquerda", icon: "arrow-left", onSelect: () => onMove(-1), disabled: position === 0 },
        { label: "Mover para a direita", icon: "arrow-right", onSelect: () => onMove(1), disabled: position === total - 1 },
        { type: "separator" },
        { label: "Excluir coluna", icon: "trash-2", isDanger: true, onSelect: onDelete, disabled: inUse, description: reason },
    ]
    return (
        <span {...guideTarget("funil.coluna-menu")}>
            <ActionMenu items={items} label={`Ações da coluna ${column.nome}`} size="sm" />
        </span>
    )
}
