"use client"

import { Loader2, UserPlus } from "lucide-react"
import { BulkActionBar } from "@/components/bulk/BulkActionBar"
import { Button } from "@/components/ui/button"
import { BulkAssignBar } from "@/features/funnel/components/BulkAssignBar"
import type { PortfolioRequestDto, PortfolioSellerDto } from "../../types"
import { TransferProgress } from "../clients/TransferProgress"

const CLIENT_LABEL = { singular: "cliente selecionado", plural: "clientes selecionados" }

interface BolsaoAssignBarProps {
    count: number
    sellers: PortfolioSellerDto[]
    /** Atendendo "Pedir mais clientes": o destino é fixo (quem pediu). */
    pedido: PortfolioRequestDto | null
    pending: boolean
    progress: { done: number; total: number } | null
    onAssign: (paraId: string, paraNome: string | null) => void
    onClear: () => void
}

/** Barra de lote do Bolsão na tela Carteiras (issue #88): "Atribuir a…" ou, no pedido, "Atribuir a {nome}". */
export function BolsaoAssignBar({ count, sellers, pedido, pending, progress, onAssign, onClear }: BolsaoAssignBarProps) {
    const footer = progress ? <TransferProgress progress={progress} /> : undefined
    if (pedido) {
        return (
            <BulkActionBar count={count} label={CLIENT_LABEL} ariaLabel="Atender o pedido" onClear={onClear} clearDisabled={pending} footer={footer}>
                <Button size="sm" variant="secondary" disabled={pending} onClick={() => onAssign(pedido.solicitanteId, pedido.solicitanteNome)}>
                    {pending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden /> : <UserPlus className="mr-1.5 h-3.5 w-3.5" aria-hidden />}
                    Atribuir a {pedido.solicitanteNome}
                </Button>
            </BulkActionBar>
        )
    }
    return (
        <BulkAssignBar
            count={count}
            members={sellers.map((seller) => ({ id: seller.id, nome: seller.nome, filiais: seller.filiais === "global" ? [] : seller.filiais }))}
            onApply={onAssign}
            onClear={onClear}
            disabled={pending}
            label={CLIENT_LABEL}
            footer={footer}
        />
    )
}
