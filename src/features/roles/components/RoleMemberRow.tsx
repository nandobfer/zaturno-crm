"use client"

import Link from "next/link"
import { AlertTriangle, Info, Lock, Users } from "lucide-react"
import { IconButton } from "@/components/zaturno/button"
import { Search } from "@/components/zaturno/search"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/utils"
import { USERS_PATH } from "../constants"
import type { RoleMemberOption } from "../types"

export const CURRENT_MEMBER_MISSING_BRANCH_MESSAGE =
    "Este membro não possui filial vinculada em todas as empresas. Clique para atribuir uma filial."
export const AVAILABLE_USER_MISSING_BRANCH_MESSAGE =
    "Para adicionar este usuário ao perfil, vincule ao menos uma filial em cada empresa que ele acessa."

interface MemberRowProps {
    usuario: RoleMemberOption
    selecionado: boolean
    disabled?: boolean
    immutable?: boolean
    branchIssue?: boolean
    actionDisabledReason?: string
    onAction: () => void
}

/** Uma linha dos painéis da aba Membros (copiado do Smart Desk). */
export function MemberRow({ usuario, selecionado, disabled, immutable, branchIssue, actionDisabledReason, onAction }: MemberRowProps) {
    const branchMessage = selecionado ? CURRENT_MEMBER_MISSING_BRANCH_MESSAGE : AVAILABLE_USER_MISSING_BRANCH_MESSAGE
    const action =
        !disabled && !immutable ? (
            <IconButton
                icon={selecionado ? "minus" : "plus"}
                label={`${selecionado ? "Remover" : "Adicionar"} ${usuario.nome}`}
                size="sm"
                appearance={selecionado ? "danger-subtle" : "subtle"}
                onClick={onAction}
                disabled={!!actionDisabledReason}
                className={cn("shrink-0", !selecionado && "text-brand")}
            />
        ) : null

    return (
        <div
            className={cn(
                "flex items-center gap-2.5 rounded-lg border p-2.5 transition-colors",
                branchIssue && selecionado
                    ? "border-default bg-warning"
                    : selecionado
                      ? "border-brand bg-selected"
                      : "border-default",
            )}
        >
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{usuario.nome}</span>
                <span className="block truncate text-[11px] text-muted-foreground">{usuario.email}</span>
            </span>

            {branchIssue && (
                <Tooltip content={branchMessage}>
                    <Link
                        href={USERS_PATH}
                        className={cn(
                            "flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused",
                            selecionado ? "text-warning hover:bg-neutral-subtle-hovered" : "text-subtle hover:bg-neutral-subtle-hovered hover:text-default",
                        )}
                        aria-label={"Atribuir filial para " + usuario.nome}
                        title={branchMessage}
                    >
                        {selecionado ? <AlertTriangle className="h-4 w-4" /> : <Info className="h-4 w-4" />}
                        <span>Atribuir filial</span>
                    </Link>
                </Tooltip>
            )}

            {immutable && !disabled ? (
                <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center text-muted-foreground/60"
                    aria-label="Você não pode alterar seu próprio perfil"
                    title="Você não pode alterar seu próprio perfil"
                >
                    <Lock className="h-3.5 w-3.5" />
                </span>
            ) : actionDisabledReason && action ? (
                <Tooltip content={actionDisabledReason}>
                    <span className="inline-flex" tabIndex={0}>
                        {action}
                    </span>
                </Tooltip>
            ) : (
                action
            )}
        </div>
    )
}

interface SearchInputProps {
    value: string
    onChange: (value: string) => void
    placeholder: string
    /** `aria-label` — os dois campos precisam de nomes distintos. */
    label: string
    disabled?: boolean
}

export function MemberSearchInput({ value, onChange, placeholder, label, disabled }: SearchInputProps) {
    return (
        <Search label={label} value={value} onValueChange={onChange} placeholder={placeholder} disabled={disabled} />
    )
}

export function MemberEmptyState({ texto }: { texto: string }) {
    return (
        <div className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">
            <Users className="mx-auto mb-2 h-7 w-7 opacity-20" />
            <p className="text-sm">{texto}</p>
        </div>
    )
}

/** Casa por nome OU e-mail — homônimos são comuns, e o e-mail é o desempate. */
export function filtrarMembros(usuarios: RoleMemberOption[], busca: string): RoleMemberOption[] {
    const termo = busca.trim().toLowerCase()
    if (!termo) return usuarios
    return usuarios.filter((u) => u.nome?.toLowerCase().includes(termo) || u.email?.toLowerCase().includes(termo))
}
