"use client"

import { useState } from "react"
import { Combobox } from "@/components/crm/combobox"
import { Label } from "@/components/zaturno/field"
import { Modal } from "@/components/zaturno/modal"
import type { PurchaseWindow } from "../../constants"
import type { PurchaseStatusSettingsDto } from "../../types"
import { PurchaseWindowForm } from "./PurchaseWindowForm"

type Filial = PurchaseStatusSettingsDto["filiais"][number]

interface BranchPurchaseWindowDialogProps {
    /** `null` fechado; `{ filial: null }` escolhendo a filial; com filial, editando a dela. */
    state: { filial: Filial | null } | null
    /** Filiais que ainda usam a da empresa (opções ao criar uma regra). */
    options: Filial[]
    empresa: PurchaseWindow
    saving: boolean
    onClose: () => void
    onSave: (filial: Filial, regra: PurchaseWindow) => Promise<boolean>
}

/** Modal da regra própria de uma filial: escolhe a filial (ao criar) e ajusta a régua, partindo da regra da empresa. */
export function BranchPurchaseWindowDialog({ state, options, empresa, saving, onClose, onSave }: BranchPurchaseWindowDialogProps) {
    const [chosenId, setChosenId] = useState<string | null>(null)
    const filial = state?.filial ?? options.find((option) => option.id === chosenId) ?? null
    const close = () => {
        setChosenId(null)
        onClose()
    }

    return (
        <Modal
            open={state !== null}
            onOpenChange={(open) => !open && close()}
            title={state?.filial ? `Regra da filial ${state.filial.nome}` : "Regra para uma filial"}
            description="Vale para os clientes da filial, no lugar da regra da empresa."
            className="max-w-xl"
        >
            <div className="space-y-4 pb-300">
                {state && !state.filial && (
                    <div className="space-y-1.5">
                        <Label htmlFor="purchase-window-branch">Filial</Label>
                        <Combobox
                            id="purchase-window-branch"
                            options={options.map((option) => ({ value: option.id, label: `${option.codigo} · ${option.nome}` }))}
                            value={chosenId ?? undefined}
                            onValueChange={setChosenId}
                            placeholder="Escolha a filial"
                            searchPlaceholder="Buscar filial..."
                            emptyText="Nenhuma filial encontrada."
                        />
                    </div>
                )}
                {filial && (
                    <PurchaseWindowForm
                        key={filial.id}
                        value={filial.regra ?? empresa}
                        saving={saving}
                        onSubmit={async (regra) => {
                            if (await onSave(filial, regra)) close()
                        }}
                    />
                )}
            </div>
        </Modal>
    )
}
