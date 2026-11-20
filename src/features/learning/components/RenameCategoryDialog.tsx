"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { CATEGORY_NAME_MAX } from "../constants"
import { useCategoryMutations } from "../hooks/useLearningMutations"
import type { CategoryDto } from "../services/category-service"
import { serverFieldMessage } from "../utils/server-field-message"

/** Janela de renomear categoria (nome único sem diferenciar maiúsculas: erro no próprio campo). */
export function RenameCategoryDialog({ category, onClose }: { category: CategoryDto | null; onClose: () => void }) {
    const { update } = useCategoryMutations()
    // O pai remonta o diálogo a cada categoria (`key`), então o campo já nasce com o nome atual.
    const [nome, setNome] = useState(category?.nome ?? "")
    const [error, setError] = useState<string>()

    async function save() {
        if (!category) return
        const trimmed = nome.trim()
        if (!trimmed) return setError("Informe o nome.")
        try {
            await update.mutateAsync({ id: category.id, input: { nome: trimmed } })
            toast.success("Categoria renomeada.")
            onClose()
        } catch (err) {
            const field = serverFieldMessage(err, "nome")
            if (field) setError(field)
            else toast.error(apiErrorMessage(err, "Não foi possível renomear."))
        }
    }

    return (
        <Modal
            open={category !== null}
            onOpenChange={(open) => !open && onClose()}
            title="Renomear categoria"
            size="sm"
            footer={
                <>
                    <Button onClick={onClose}>Cancelar</Button>
                    <Button appearance="primary" isLoading={update.isPending} onClick={() => void save()}>
                        Salvar
                    </Button>
                </>
            }
        >
            <TextField label="Nome" isRequired maxLength={CATEGORY_NAME_MAX} value={nome} error={error} onChange={(event) => { setNome(event.target.value); setError(undefined) }} />
        </Modal>
    )
}
