"use client"

import { FieldError } from "@/components/zaturno/field"
import { cn } from "@/lib/zaturno/utils"
import { UserRoleSelect } from "@/features/users/components/UserRoleSelect"
import { LinkChecklist } from "@/features/users/components/UserCompanyLinks"
import type { CompanyUserLinkUpdate } from "../schemas"
import type { CompanyUserOptionsDto } from "../types"

/** Contorno de erro de um grupo sem controle nativo, na cor de erro do DS (como no formulário de usuário). */
const INVALID_RING = "ring-1 ring-(--sp-border-danger) ring-offset-4 ring-offset-(--sp-elevation-surface)"

interface CompanyLinkEditorProps {
    value: CompanyUserLinkUpdate
    onChange: (next: CompanyUserLinkUpdate) => void
    options: CompanyUserOptionsDto | undefined
    isLoading?: boolean
    cargosError?: string
    disabled?: boolean
}

/**
 * Vínculo com ESTA empresa (ZC-17): os perfis nela (substituem os globais aqui dentro) e, opcionalmente, as
 * regionais e filiais dela. Só aparecem perfis que a empresa pode dar e só as filiais desta empresa.
 */
export function CompanyLinkEditor({ value, onChange, options, isLoading, cargosError, disabled }: CompanyLinkEditorProps) {
    return (
        <div className="space-y-5">
            <section className="space-y-2">
                <h3 className="text-sm font-semibold">Perfis nesta empresa</h3>
                <p className="text-xs text-muted-foreground">Definem o que a pessoa pode fazer neste CRM. Nas outras empresas dela, nada muda.</p>
                <div data-invalid={cargosError ? "true" : undefined} className={cn("rounded-md", cargosError && INVALID_RING)}>
                    <UserRoleSelect
                        value={value.cargos}
                        onChange={(cargos) => onChange({ ...value, cargos })}
                        roles={options?.roles}
                        isLoading={isLoading}
                        readOnly={disabled}
                    />
                </div>
                <FieldError id="company-user-cargos-erro" error={cargosError} />
            </section>
            <section className="space-y-2">
                <h3 className="text-sm font-semibold">Regionais e filiais</h3>
                <p className="text-xs text-muted-foreground">Opcional. Perfis restritos por filial só veem os dados das filiais marcadas.</p>
                <LinkChecklist
                    link={{ companyId: "", filiais: value.filiais, regionais: value.regionais }}
                    branches={options?.branches ?? []}
                    regions={options?.regions ?? []}
                    isLoading={isLoading}
                    disabled={disabled}
                    onChange={(next) => onChange({ ...value, filiais: next.filiais, regionais: next.regionais })}
                />
            </section>
        </div>
    )
}
