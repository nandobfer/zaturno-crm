"use client"

import { useState } from "react"
import { Users } from "lucide-react"
import { Search } from "@/components/zaturno/search"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { RoleChip } from "@/features/roles/components/permissions/RoleChip"
import { useViewAsUsers } from "../hooks/useViewAsOptions"
import type { ViewAsUserOption } from "../schemas"
import { ViewAsStepHeader } from "./ViewAsStepHeader"

interface ViewAsUserStepProps {
    activeUserId: string | null
    onBack(): void
    onPick(user: ViewAsUserOption): void
}

/**
 * "Selecionar usuário": abre com os primeiros 20 usuários ativos por nome; a digitação filtra
 * no servidor (nome ou e-mail, sem acento nem maiúsculas), com debounce e cancelamento.
 */
export function ViewAsUserStep({ activeUserId, onBack, onPick }: ViewAsUserStepProps) {
    const [search, setSearch] = useState("")
    const { data, isPending, isError, refetch, isFetching, term } = useViewAsUsers(search, true)
    const items = data?.items ?? []

    return (
        <div className="flex flex-col">
            <ViewAsStepHeader title="Selecionar usuário" subtitle="Simula exatamente o acesso do usuário" onBack={onBack} />
            <Search
                autoFocus
                label="Buscar usuário"
                placeholder="Buscar por nome ou e-mail"
                value={search}
                onValueChange={setSearch}
                isLoading={isFetching && !isPending}
                className="px-2 pb-2"
            />
            <div className="max-h-72 overflow-y-auto px-1 pb-1" role="listbox" aria-label="Usuários">
                {isPending ? (
                    <div className="space-y-2 p-2" data-testid="view-as-users-loading">
                        {[0, 1, 2, 3].map((index) => (
                            <Skeleton key={index} shape="rect" height="2.5rem" />
                        ))}
                    </div>
                ) : isError ? (
                    <ErrorState title="Não foi possível buscar os usuários" onRetry={() => void refetch()} />
                ) : items.length === 0 ? (
                    <EmptyState icon={Users} title={term ? `Nenhum usuário encontrado para “${term}”` : "Nenhum usuário ativo"} className="py-6" />
                ) : (
                    items.map((user) => (
                        <button
                            key={user.id}
                            type="button"
                            role="option"
                            aria-selected={user.id === activeUserId}
                            onClick={() => onPick(user)}
                            className="flex w-full flex-col gap-1 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none aria-selected:bg-muted"
                        >
                            <span className="min-w-0">
                                <span className="block truncate text-sm font-medium text-foreground">{user.nome}</span>
                                <span className="block truncate text-[11px] text-muted-foreground">{user.email}</span>
                            </span>
                            {user.cargos.length > 0 ? (
                                <span className="flex flex-wrap gap-1">
                                    {user.cargos.map((cargo) => (
                                        <RoleChip key={cargo.id} cargo={cargo} />
                                    ))}
                                </span>
                            ) : (
                                <span className="text-[11px] text-muted-foreground">Sem perfil ativo</span>
                            )}
                        </button>
                    ))
                )}
            </div>
        </div>
    )
}
