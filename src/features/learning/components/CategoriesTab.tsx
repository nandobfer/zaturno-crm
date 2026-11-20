"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Switch } from "@/components/zaturno/switch"
import { TextField } from "@/components/zaturno/text-field"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { CATEGORY_NAME_MAX } from "../constants"
import { useCategoryMutations } from "../hooks/useLearningMutations"
import { useCategories } from "../hooks/useLearningQueries"
import type { CategoryDto } from "../services/category-service"
import { coursesCountLabel } from "../utils/lessons-count-label"
import { RenameCategoryDialog } from "./RenameCategoryDialog"
import { serverFieldMessage } from "../utils/server-field-message"

/** Aba Categorias: nova categoria, renomear e ativar/desativar. Não há exclusão. */
export function CategoriesTab() {
    const { data: categories, isLoading, isError, refetch } = useCategories()
    const { create, update } = useCategoryMutations()
    const [nome, setNome] = useState("")
    const [nameError, setNameError] = useState<string>()
    const [renaming, setRenaming] = useState<CategoryDto | null>(null)
    const [deactivating, setDeactivating] = useState<CategoryDto | null>(null)

    async function submit() {
        const trimmed = nome.trim()
        if (!trimmed) return setNameError("Informe o nome.")
        try {
            await create.mutateAsync({ nome: trimmed })
            setNome("")
            setNameError(undefined)
            toast.success("Categoria criada.")
        } catch (error) {
            const field = serverFieldMessage(error, "nome")
            if (field) setNameError(field)
            else toast.error(apiErrorMessage(error, "Não foi possível criar a categoria."))
        }
    }

    async function setActive(category: CategoryDto, ativa: boolean) {
        try {
            await update.mutateAsync({ id: category.id, input: { ativa } })
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível alterar a categoria."))
        }
    }

    return (
        <div className="space-y-4">
            <form
                className="flex flex-wrap items-start gap-3"
                onSubmit={(event) => {
                    event.preventDefault()
                    void submit()
                }}
                noValidate
            >
                <TextField label="Nome da nova categoria:" className="min-w-[14rem] flex-1" maxLength={CATEGORY_NAME_MAX} value={nome} error={nameError} onChange={(event) => { setNome(event.target.value); setNameError(undefined) }} />
                <Button type="submit" appearance="primary" iconBefore="plus" isLoading={create.isPending} className="mt-6">
                    Nova categoria
                </Button>
            </form>

            <section aria-labelledby="category-rules" className="space-y-1 rounded-xl border border-default bg-surface-raised p-4">
                <h3 id="category-rules" className="text-heading-xsmall font-semibold text-default">
                    Regras das categorias
                </h3>
                <p className="text-body text-subtle">
                    Categoria desativada some do filtro do Aprender e não pode ser escolhida em novos cursos. Os cursos que já têm a categoria continuam com ela. Não há exclusão: desative a que não for mais usada.
                </p>
            </section>

            {isLoading && <Skeleton shape="rect" height="12rem" />}
            {isError && <ErrorState title="Não foi possível carregar as categorias" onRetry={() => void refetch()} />}
            {categories && categories.length === 0 && <EmptyState icon="folder" title="Nenhuma categoria" description="Crie a primeira categoria acima." />}
            {categories && categories.length > 0 && (
                <ul className="m-0 divide-y divide-default overflow-hidden rounded-xl border border-default bg-surface-raised p-0">
                    {categories.map((category) => (
                        <li key={category.id} className="flex flex-wrap items-center gap-3 p-3">
                            <div className="min-w-0 flex-1">
                                <p className="text-heading-xsmall font-semibold text-default">{category.nome}</p>
                                <p className="text-body text-subtle">{coursesCountLabel(category.cursosCount)}</p>
                            </div>
                            <Button size="sm" iconBefore="pencil" onClick={() => setRenaming(category)}>
                                Renomear
                            </Button>
                            <Switch
                                label="Ativa"
                                checked={category.ativa}
                                isLoading={update.isPending && update.variables?.id === category.id}
                                onCheckedChange={(checked) => (!checked && category.cursosCount > 0 ? setDeactivating(category) : void setActive(category, checked))}
                            />
                        </li>
                    ))}
                </ul>
            )}

            <RenameCategoryDialog key={renaming?.id ?? "none"} category={renaming} onClose={() => setRenaming(null)} />
            <ConfirmDialog
                open={deactivating !== null}
                onOpenChange={(open) => !open && setDeactivating(null)}
                title="Desativar categoria?"
                description={deactivating ? `${deactivating.cursosCount} ${deactivating.cursosCount === 1 ? "curso continua" : "cursos continuam"} com esta categoria.` : ""}
                confirmLabel="Desativar"
                appearance="primary"
                onConfirm={async () => {
                    if (deactivating) await update.mutateAsync({ id: deactivating.id, input: { ativa: false } })
                }}
            />
        </div>
    )
}
