"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { Modal, footerClasses } from "@/components/zaturno/modal"
import { cn } from "@/lib/zaturno/utils"
import type { OfferCondition } from "../../hooks/useOfferConditions"
import type { OfferLine } from "../../lines"
import type { LineCheckProduct, OfferPeriod } from "../../pricing"
import { linesErrors, OfferLinesEditor } from "../shared/OfferLinesEditor"

interface OfferItemLinesDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    productName: string
    value: OfferLine[]
    onApply: (linhas: OfferLine[]) => void
    product: LineCheckProduct
    ufs: readonly string[] | null
    periodo: OfferPeriod
    conditions: readonly OfferCondition[]
    rotulos: Readonly<Record<string, string>>
    /** Somente leitura (oferta travada ou sem permissão): sem "Aplicar". */
    disabled?: boolean
}

/** Preços do produto por UF e por condição na oferta (#267): edita um rascunho e aplica no formulário. */
export function OfferItemLinesDialog({ open, onOpenChange, productName, ...rest }: OfferItemLinesDialogProps) {
    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            icon="map-pin"
            size="xl"
            title={`Preços de ${productName} na oferta`}
            description="Na venda pela UF vale a linha dela; sem ela, a de Todas as UFs. Campo em branco usa o preço da tabela da UF."
        >
            {open && <LinesDialogBody {...rest} onClose={() => onOpenChange(false)} />}
        </Modal>
    )
}

function LinesDialogBody({ value, onApply, product, ufs, periodo, conditions, rotulos, disabled, onClose }: Omit<OfferItemLinesDialogProps, "open" | "onOpenChange" | "productName"> & { onClose: () => void }) {
    const [draft, setDraft] = useState<OfferLine[]>(value)
    const invalid = draft.length === 0 || linesErrors(draft, product, ufs, periodo, rotulos).some(Boolean)
    return (
        <>
            <div className="py-2">
                <OfferLinesEditor value={draft} onChange={setDraft} product={product} ufs={ufs} periodo={periodo} conditions={conditions} rotulos={rotulos} disabled={disabled} />
            </div>
            <div className={cn(footerClasses, "-mx-300 border-t border-default")}>
                <Button onClick={onClose}>{disabled ? "Fechar" : "Cancelar"}</Button>
                {!disabled && <Button
                    appearance="primary"
                    disabled={invalid}
                    onClick={() => {
                        onApply(draft)
                        onClose()
                    }}
                >
                    Aplicar
                </Button>}
            </div>
        </>
    )
}
