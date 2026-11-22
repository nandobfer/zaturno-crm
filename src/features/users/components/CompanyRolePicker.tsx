"use client"

import type { UnassignableReason } from "@nandobfer/perfix"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/utils"
import type { AssignableRole } from "../hooks/useUsersAdmin"
import { UNASSIGNABLE_PROFILE_LABELS } from "../utils/profile-labels"

interface CompanyRolePickerProps {
    label: string
    hint?: string
    roles: AssignableRole[]
    value: string[]
    disabled?: boolean
    onChange: (roleIds: string[]) => void
}

/**
 * Perfis de UMA empresa (ZC-17), em formato compacto para caber no vínculo: cada perfil é um botão de alternar.
 * Perfil fora do alcance de quem edita fica esmaecido, com o motivo na dica (a mesma regra do servidor).
 */
export function CompanyRolePicker({ label, hint, roles, value, disabled, onChange }: CompanyRolePickerProps) {
    const selected = new Set(value)
    return (
        <fieldset className="space-y-1.5" disabled={disabled}>
            <legend className="text-xs font-medium">{label}</legend>
            {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
            <div className="flex flex-wrap gap-1.5">
                {roles.map((role) => {
                    const marcado = selected.has(role.id)
                    const bloqueado = role.bloqueado
                    const motivo = bloqueado
                        ? role.motivo
                            ? UNASSIGNABLE_PROFILE_LABELS[role.motivo as UnassignableReason]
                            : "Você não pode conceder este perfil"
                        : undefined
                    const button = (
                        <button
                            key={role.id}
                            type="button"
                            aria-pressed={marcado}
                            disabled={disabled || bloqueado}
                            onClick={() => onChange(marcado ? value.filter((id) => id !== role.id) : [...value, role.id])}
                            className={cn(
                                "rounded-full border px-2.5 py-1 text-xs transition-colors",
                                marcado ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/60",
                                (disabled || bloqueado) && "cursor-not-allowed opacity-50",
                            )}
                        >
                            {role.nome}
                        </button>
                    )
                    return motivo ? (
                        <Tooltip key={role.id} content={motivo} delay={200}>
                            <span>{button}</span>
                        </Tooltip>
                    ) : (
                        button
                    )
                })}
            </div>
        </fieldset>
    )
}
