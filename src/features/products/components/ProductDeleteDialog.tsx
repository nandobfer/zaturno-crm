"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Modal } from "@/components/zaturno/modal"
import { useDeleteProduct } from "../hooks/useProducts"
import type { ProductDto } from "../types"

interface ProductDeleteDialogProps {
    product: ProductDto | null
    onOpenChange: (open: boolean) => void
    onDeleted?: () => void
}

/** Confirmação explícita de exclusão. Produto em oferta é recusado (409): a mensagem orienta desativar. */
export function ProductDeleteDialog({ product, onOpenChange, onDeleted }: ProductDeleteDialogProps) {
    const remove = useDeleteProduct()
    // O último produto segura o texto (e o tipo de diálogo) enquanto a saída anima.
    const [last, setLast] = useState(product)
    if (product && product !== last) setLast(product)
    const shown = product ?? last
    const open = Boolean(product)

    if (shown && shown.ofertas > 0) {
        return (
            <Modal
                open={open}
                onOpenChange={onOpenChange}
                size="sm"
                title="Excluir produto?"
                description={`“${shown.nome}” está em ${shown.ofertas} ${shown.ofertas === 1 ? "oferta" : "ofertas"} e não pode ser excluído. Desative o produto ou tire-o das ofertas.`}
                footer={<Button onClick={() => onOpenChange(false)}>Fechar</Button>}
            />
        )
    }

    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            title="Excluir produto?"
            description={`O produto “${shown?.nome ?? ""}” será excluído permanentemente.`}
            confirmLabel="Excluir produto"
            errorMessage="Não foi possível excluir o produto. Tente de novo."
            onConfirm={async () => {
                if (!shown) return
                await remove.mutateAsync(shown.id)
                onDeleted?.()
            }}
        />
    )
}
