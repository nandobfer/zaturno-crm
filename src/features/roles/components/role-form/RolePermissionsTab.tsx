"use client"

import type { FieldErrors } from "react-hook-form"
import type { PermissionBranchDef } from "@nandobfer/perfix"
import { Alert } from "@/components/zaturno/alert"
import { FieldError } from "@/components/zaturno/field"
import { reconcilePermissionDependencies } from "@/lib/permissions/dependencies"
import type { RoleFormData } from "../../schemas/role.schema"
import { PermissionTree } from "../permissions/PermissionTree"

interface RolePermissionsTabProps {
    selecionadas: ReadonlySet<string>
    onChange: (next: Set<string>) => void
    readOnly: boolean
    errors: FieldErrors<RoleFormData>
    /** Membros atuais do perfil (para o aviso de impacto). */
    usuariosCount: number
    /** Permissões que os membros PERDEM ao salvar. */
    removidas: number
    /** Árvore já filtrada (perfis da empresa, ZC-26). */
    nodes?: readonly PermissionBranchDef[]
    /** Chaves do perfil fora da árvore de quem edita, mantidas ao salvar (ZC-26, P3). */
    hiddenCount?: number
}

/** Aba Permissões do formulário de perfil (copiada do `RoleForm` do Smart Desk). */
export function RolePermissionsTab({ selecionadas, onChange, readOnly, errors, usuariosCount, removidas, nodes, hiddenCount }: RolePermissionsTabProps) {
    const mostrarImpacto = usuariosCount > 0 && removidas > 0

    return (
        <>
            {mostrarImpacto && (
                <Alert appearance="warning">
                    <strong>
                        {usuariosCount} membro
                        {usuariosCount === 1 ? "" : "s"}
                    </strong>{" "}
                    {/* Palavra inteira no ternário: o acento MUDA de lugar no plural ("perderá" → "perderão"). */}
                    {usuariosCount === 1 ? "perderá" : "perderão"}{" "}
                    <strong>
                        {removidas} permiss
                        {removidas === 1 ? "ão" : "ões"}
                    </strong>{" "}
                    ao salvar.
                </Alert>
            )}

            {/* Dependências entre permissões (ex.: responder conversas de outra pessoa liga "Responder conversas"). */}
            <div data-invalid={errors.permissoes ? "true" : undefined}>
                <PermissionTree
                    selected={selecionadas}
                    onChange={(next) => onChange(reconcilePermissionDependencies(selecionadas, next))}
                    readOnly={readOnly}
                    nodes={nodes}
                    hiddenCount={hiddenCount}
                />
            </div>

            {/* `errors.permissoes.message` só existe em erro do ARRAY (ex.: o `.max(200)`). Erro de
                ITEM mora em `errors.permissoes[i]`, sem `.message` no objeto de fora — daí o fallback. */}
            <FieldError id="permissoes-error" error={errors.permissoes ? (errors.permissoes.message ?? "Uma ou mais permissões são inválidas.") : undefined} />
        </>
    )
}
