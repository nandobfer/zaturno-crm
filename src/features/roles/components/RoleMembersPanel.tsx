"use client"

import { useMemo, useState } from "react"
import { Badge } from "@/components/zaturno/badge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { useRoleMemberOptions } from "../hooks/useRoleMemberOptions"
import type { RoleMemberOption } from "../types"
import { hasAssociatedBranch } from "../utils/has-associated-branch"
import { AVAILABLE_USER_MISSING_BRANCH_MESSAGE, MemberEmptyState, MemberRow, MemberSearchInput, filtrarMembros } from "./RoleMemberRow"

interface RoleMembersPanelProps {
    /** Ids dos usuários membros. É a lista COMPLETA, não um delta. */
    value: string[]
    onChange: (userIds: string[]) => void
    /** Usuários que permanecem visíveis, mas não podem entrar nem sair do perfil. */
    immutableUserIds?: string[]
    disabled?: boolean
    /** Explica por que a edição está bloqueada, quando está. */
    disabledReason?: string
    /** Bloqueia somente novas entradas; membros atuais ainda podem ser removidos. */
    additionsDisabled?: boolean
    additionsDisabledReason?: string
    /** Perfil restringe o escopo `filial`: sinaliza membros sem filial e impede novas inclusões. */
    branchRestrictionEnabled?: boolean
}

const PANEL_NOTE = "rounded-lg border border-default bg-surface-sunken px-3 py-2 text-xs text-subtle"

/**
 * Membros de um perfil, em dois painéis lado a lado (copiado do Smart Desk): quem já é membro e
 * quem pode ser adicionado. Totalmente controlado — a lista pertence ao formulário, que a envia
 * para `PUT /api/roles/[id]/members`.
 */
export function RoleMembersPanel({
    value,
    onChange,
    immutableUserIds = [],
    disabled,
    disabledReason,
    additionsDisabled,
    additionsDisabledReason,
    branchRestrictionEnabled = false,
}: RoleMembersPanelProps) {
    // Uma busca por painel: um campo único esconderia membros atuais pelo termo de quem adicionar.
    const [buscaMembros, setBuscaMembros] = useState("")
    const [buscaDisponiveis, setBuscaDisponiveis] = useState("")
    const { usuarios, isLoading } = useRoleMemberOptions()

    const selecionados = useMemo(() => new Set(value), [value])
    const imutaveis = useMemo(() => new Set(immutableUserIds), [immutableUserIds])
    const membros = useMemo(() => usuarios.filter((u) => selecionados.has(u._id)), [usuarios, selecionados])
    const membrosFiltrados = useMemo(() => filtrarMembros(membros, buscaMembros), [membros, buscaMembros])
    const disponiveis = useMemo(
        () => filtrarMembros(usuarios.filter((u) => !selecionados.has(u._id)), buscaDisponiveis),
        [usuarios, selecionados, buscaDisponiveis],
    )

    const branchIssue = (usuario: RoleMemberOption) => branchRestrictionEnabled && !hasAssociatedBranch(usuario)

    const adicionar = (usuario: RoleMemberOption) => {
        if (disabled || additionsDisabled || branchIssue(usuario)) return
        onChange([...value, usuario._id])
    }

    const remover = (userId: string) => {
        if (disabled) return
        onChange(value.filter((id) => id !== userId))
    }

    if (isLoading) {
        return (
            <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, index) => (
                    <Skeleton key={index} shape="rect" height="3rem" />
                ))}
            </div>
        )
    }

    return (
        <div className="space-y-3">
            {disabled && disabledReason && <p className={PANEL_NOTE}>{disabledReason}</p>}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <section className="space-y-2">
                    <header className="flex h-6 items-center justify-between">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Membros do perfil</h3>
                        <Badge count={membros.length} max={999} />
                    </header>

                    <MemberSearchInput value={buscaMembros} onChange={setBuscaMembros} placeholder="Buscar entre os membros..." label="Buscar membro" disabled={disabled} />

                    {membros.length === 0 ? (
                        <MemberEmptyState texto="Nenhum membro ainda. Adicione ao lado." />
                    ) : membrosFiltrados.length === 0 ? (
                        <MemberEmptyState texto="Nenhum membro encontrado para esta busca." />
                    ) : (
                        <div className="max-h-[320px] space-y-1 overflow-y-auto pr-1">
                            {membrosFiltrados.map((usuario) => (
                                <MemberRow
                                    key={usuario._id}
                                    usuario={usuario}
                                    selecionado
                                    disabled={disabled}
                                    immutable={imutaveis.has(usuario._id)}
                                    branchIssue={branchIssue(usuario)}
                                    onAction={() => remover(usuario._id)}
                                />
                            ))}
                        </div>
                    )}
                </section>

                <section className="space-y-2">
                    <header className="flex h-6 items-center">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Adicionar membros</h3>
                    </header>

                    <MemberSearchInput
                        value={buscaDisponiveis}
                        onChange={setBuscaDisponiveis}
                        placeholder="Buscar por nome ou e-mail..."
                        label="Buscar usuário"
                        disabled={disabled || additionsDisabled}
                    />

                    {!disabled && additionsDisabled && additionsDisabledReason && <p className={PANEL_NOTE}>{additionsDisabledReason}</p>}

                    {disponiveis.length === 0 ? (
                        <MemberEmptyState
                            texto={buscaDisponiveis.trim() ? "Nenhum usuário encontrado para esta busca." : "Todos os usuários já são membros deste perfil."}
                        />
                    ) : (
                        <div className="max-h-[320px] space-y-1 overflow-y-auto pr-1">
                            {disponiveis.map((usuario) => (
                                <MemberRow
                                    key={usuario._id}
                                    usuario={usuario}
                                    selecionado={false}
                                    disabled={disabled || additionsDisabled}
                                    immutable={imutaveis.has(usuario._id)}
                                    branchIssue={branchIssue(usuario)}
                                    actionDisabledReason={branchIssue(usuario) ? AVAILABLE_USER_MISSING_BRANCH_MESSAGE : undefined}
                                    onAction={() => adicionar(usuario)}
                                />
                            ))}
                        </div>
                    )}
                </section>
            </div>
        </div>
    )
}
