"use client"

import { useState, type ReactNode } from "react"
import { BulkActionBar } from "@/components/bulk/BulkActionBar"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"

interface BulkAssignBarProps {
    count: number
    members: CompanyMemberOption[]
    onApply: (responsavelId: string, nome: string | null) => void
    onClear: () => void
    /** Sem `funnel.assign_bulk`, a barra mostra só as outras ações (visão Lista). */
    canAssign?: boolean
    /** Ao lado da contagem (ex.: "Selecionar todos os N do filtro"). */
    extra?: ReactNode
    /** Outras ações em lote (visão Lista: mover, perder, exportar). */
    children?: ReactNode
    disabled?: boolean
    /** Itens selecionados (padrão: leads) — a tela Carteiras usa clientes (issue #88). */
    label?: { singular: string; plural: string }
    /** Botão e seletor (padrão: "Atribuir" / "Atribuir a..."). */
    actionLabel?: string
    placeholder?: string
    /** Abaixo da linha principal (ex.: progresso). */
    footer?: ReactNode
}

const LEAD_LABEL = { singular: "lead selecionado", plural: "leads selecionados" }

/**
 * Barra FIXA de ações em lote do funil (FR-025): aparece com animação ao selecionar leads. No
 * kanban, só "Atribuir"; na Lista, também as ações que a pessoa pode fazer (`children`). Também serve a
 * tela Carteiras ("Transferir para...", issue #88).
 */
export function BulkAssignBar({
    count,
    members,
    onApply,
    onClear,
    canAssign = true,
    extra,
    children,
    disabled,
    label = LEAD_LABEL,
    actionLabel = "Atribuir",
    placeholder = "Atribuir a...",
    footer,
}: BulkAssignBarProps) {
    const [target, setTarget] = useState<string>("")
    return (
        <BulkActionBar count={count} label={label} ariaLabel="Ações em lote" onClear={onClear} extra={extra} footer={footer} clearDisabled={disabled}>
            {canAssign && (
                <>
                    <Select value={target} onValueChange={setTarget} disabled={disabled}>
                        <SelectTrigger className="h-8 w-[180px] bg-background text-xs text-foreground" aria-label={placeholder.replace(/\.+$/, "")}>
                            <SelectValue placeholder={placeholder} />
                        </SelectTrigger>
                        <SelectContent>
                            {members.map((member) => (
                                <SelectItem key={member.id} value={member.id}>
                                    {member.nome}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Button size="sm" variant="secondary" disabled={!target || disabled} onClick={() => onApply(target, members.find((member) => member.id === target)?.nome ?? null)}>
                        {actionLabel}
                    </Button>
                </>
            )}
            {children}
        </BulkActionBar>
    )
}
