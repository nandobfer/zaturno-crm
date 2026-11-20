"use client"

import { useMemo, useState } from "react"
import { MapPin } from "lucide-react"
import { Search } from "@/components/zaturno/search"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { normalizeText } from "@/lib/text/search"
import type { ViewAsBranchOption } from "../schemas"
import { ViewAsStepHeader } from "./ViewAsStepHeader"

interface ViewAsBranchStepProps {
    roleName: string
    branches: ViewAsBranchOption[] | undefined
    isLoading: boolean
    isError: boolean
    onRetry(): void
    onBack(): void
    onPick(branch: ViewAsBranchOption): void
}

/** Busca local por nome ou código (sem acento nem maiúsculas). */
export function filterBranches(branches: readonly ViewAsBranchOption[], search: string): ViewAsBranchOption[] {
    const term = normalizeText(search)
    if (!term) return [...branches]
    return branches.filter((branch) => [branch.nome, branch.codigo].some((value) => normalizeText(value).includes(term)))
}

/** Etapa "Escolha a filial": perfis que restringem filial simulam uma filial da empresa atual. */
export function ViewAsBranchStep({ roleName, branches, isLoading, isError, onRetry, onBack, onPick }: ViewAsBranchStepProps) {
    const [search, setSearch] = useState("")
    const filtered = useMemo(() => filterBranches(branches ?? [], search), [branches, search])

    return (
        <div className="flex flex-col">
            <ViewAsStepHeader title="Escolha a filial" subtitle={`Perfil ${roleName}`} onBack={onBack} />
            <Search
                autoFocus
                label="Buscar filial"
                placeholder="Buscar por nome ou código"
                value={search}
                onValueChange={setSearch}
                className="px-2 pb-2"
            />
            <div className="max-h-64 overflow-y-auto px-1 pb-1" role="listbox" aria-label="Filiais">
                {isLoading ? (
                    <div className="space-y-1.5 p-2" data-testid="view-as-branches-loading">
                        {[0, 1, 2].map((index) => (
                            <Skeleton key={index} shape="rect" height="1.75rem" />
                        ))}
                    </div>
                ) : isError ? (
                    <ErrorState title="Não foi possível carregar as filiais" onRetry={onRetry} />
                ) : filtered.length === 0 ? (
                    <EmptyState
                        icon={MapPin}
                        title={search.trim() ? `Nenhuma filial encontrada para “${search.trim()}”` : "Nenhuma filial ativa nesta empresa"}
                        className="py-6"
                    />
                ) : (
                    filtered.map((branch) => (
                        <button
                            key={branch.id}
                            type="button"
                            role="option"
                            aria-selected={false}
                            onClick={() => onPick(branch)}
                            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                        >
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                            <span className="min-w-0 flex-1 truncate">{branch.nome}</span>
                            {branch.codigo && <span className="text-[10px] text-muted-foreground">{branch.codigo}</span>}
                        </button>
                    ))
                )}
            </div>
        </div>
    )
}
