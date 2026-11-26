"use client"

import { TableAction } from "@/features/cadastros/components/TableAction"
import { RoleChip } from "@/features/roles/components/permissions/RoleChip"
import type { AdminUserDto } from "../../services/user-admin-service"

const HIERARCHY_REASON = "Este usuário está acima do seu perfil."

/** O que a tabela e os cards da lista de usuários recebem (o mesmo nos dois formatos). */
export interface UserListViewProps {
    users: AdminUserDto[]
    companyName: Map<string, string>
    canEdit: boolean
    /** Quem está listando: não exclui a própria conta. */
    userId: string | null | undefined
    onEdit: (user: AdminUserDto) => void
    onDelete: (user: AdminUserDto) => void
}

export function UserRoles({ user }: { user: AdminUserDto }) {
    return (
        <div className="flex flex-wrap gap-1">
            {user.cargos.map((role) => (
                <RoleChip key={role.id} cargo={role} />
            ))}
            {user.cargos.length === 0 && <span className="text-xs text-muted-foreground">Sem perfil</span>}
        </div>
    )
}

/** Empresas do vínculo ("Todas (pelo perfil)" quando nenhum perfil restringe) e os perfis por empresa. */
export function UserCompanies({ user, companyName }: { user: AdminUserDto; companyName: Map<string, string> }) {
    return (
        <>
            {user.acessoTodasEmpresas ? "Todas (pelo perfil)" : user.empresas.map((link) => companyName.get(link.companyId) ?? "—").join(", ") || "Nenhuma"}
            {user.cargosPorEmpresa.map((item) => (
                <span key={item.companyId} className="block">
                    {companyName.get(item.companyId) ?? "—"}: {item.cargos.map((cargo) => cargo.nome).join(", ")}
                </span>
            ))}
        </>
    )
}

/** Editar e Excluir, com os motivos de bloqueio (hierarquia e a própria conta). */
export function UserActions({ user, userId, onEdit, onDelete }: { user: AdminUserDto } & Pick<UserListViewProps, "userId" | "onEdit" | "onDelete">) {
    return (
        <div className="flex items-center justify-end gap-1">
            <TableAction type="edit" onClick={() => onEdit(user)} disabled={!user.gerenciavel} disabledReason={user.gerenciavel ? undefined : HIERARCHY_REASON} />
            <TableAction
                type="delete"
                onClick={() => onDelete(user)}
                disabled={user.id === userId || !user.gerenciavel}
                disabledReason={user.id === userId ? "Você não pode excluir sua própria conta." : user.gerenciavel ? undefined : HIERARCHY_REASON}
            />
        </div>
    )
}
