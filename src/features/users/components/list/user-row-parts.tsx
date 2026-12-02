"use client"

import { StatusPill } from "@/features/cadastros/components/StatusPill"
import { TableAction } from "@/features/cadastros/components/TableAction"
import { RoleChip } from "@/features/roles/components/permissions/RoleChip"
import type { AdminUserDto } from "../../services/user-admin-service"
import { AwaitingPasswordBadge } from "../AwaitingPasswordBadge"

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
    /** Reenviar o convite de quem aguarda definir a senha (ZC-82). */
    onResendInvite?: (user: AdminUserDto) => void
    /** Usuário com o reenvio em andamento. */
    resendingId?: string | null
}

/** Ativo/Inativo e, na conta criada por convite ainda sem senha, "Aguardando definir senha" (ZC-82). */
export function UserStatus({ user }: { user: AdminUserDto }) {
    return (
        <div className="flex flex-wrap items-center gap-1">
            <StatusPill active={user.ativo} />
            {user.aguardandoSenha && <AwaitingPasswordBadge />}
        </div>
    )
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

/** Reenviar convite (quem aguarda a senha), Editar e Excluir, com os motivos de bloqueio (hierarquia e a própria conta). */
export function UserActions({ user, userId, onEdit, onDelete, onResendInvite, resendingId }: { user: AdminUserDto } & Pick<UserListViewProps, "userId" | "onEdit" | "onDelete" | "onResendInvite" | "resendingId">) {
    return (
        <div className="flex items-center justify-end gap-1">
            {user.aguardandoSenha && onResendInvite && (
                <TableAction
                    type="resend-invite"
                    onClick={() => onResendInvite(user)}
                    disabled={!user.gerenciavel || !user.ativo || resendingId === user.id}
                    disabledReason={!user.gerenciavel ? HIERARCHY_REASON : !user.ativo ? "Usuário inativo: ative-o antes de reenviar o convite." : undefined}
                />
            )}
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
