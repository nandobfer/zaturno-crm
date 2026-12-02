"use client"

import { motion } from "framer-motion"
import { Globe2 } from "lucide-react"
import { Avatar } from "@/components/zaturno/avatar"
import { tableRow } from "@/components/motion/presets"
import { StatusPill } from "@/features/cadastros/components/StatusPill"
import { TableAction } from "@/features/cadastros/components/TableAction"
import { RoleChip } from "@/features/roles/components/permissions/RoleChip"
import { AwaitingPasswordBadge } from "@/features/users/components/AwaitingPasswordBadge"
import type { CompanyUserDto } from "../types"

interface CompanyUserRowProps {
    user: CompanyUserDto
    canEdit: boolean
    blockReason?: string
    onEdit: () => void
    onUnlink: () => void
    /** Reenviar o convite (ZC-82); só aparece para quem aguarda definir a senha. */
    onResendInvite?: () => void
    resending?: boolean
}

/** Linha da lista de usuários da empresa: perfis NESTA empresa (sem perfil próprio, os que valem nela), filiais, status e ações. */
export function CompanyUserRow({ user, canEdit, blockReason, onEdit, onUnlink, onResendInvite, resending = false }: CompanyUserRowProps) {
    const usaGlobais = user.cargos.length === 0
    const perfis = usaGlobais ? user.cargosGlobais : user.cargos
    return (
        <motion.tr variants={tableRow} exit="exit" className="border-b hover:bg-muted/50">
            <td className="max-w-0 p-3">
                <div className="flex items-center gap-3">
                    <Avatar name={user.nome} src={user.fotoUrl || undefined} size="md" isDecorative />
                    <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{user.nome}</p>
                        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                    </div>
                </div>
            </td>
            <td className="p-3">
                <div className="flex flex-wrap items-center gap-1">
                    {perfis.map((role) => (
                        <RoleChip key={role.id} cargo={role} />
                    ))}
                    {perfis.length === 0 && <span className="text-xs text-muted-foreground">Sem perfil</span>}
                </div>
                {user.acessoTodasEmpresas && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-information">
                        <Globe2 className="h-3 w-3" aria-hidden />
                        Acessa todas as empresas pelo perfil global
                    </p>
                )}
            </td>
            <td className="p-3 text-xs text-muted-foreground">
                {user.regionais.length + user.filiais.length === 0
                    ? "Todas as filiais do perfil"
                    : [user.regionais.length && `${user.regionais.length} regional(is)`, user.filiais.length && `${user.filiais.length} filial(is)`]
                          .filter(Boolean)
                          .join(" · ")}
            </td>
            <td className="p-3">
                <div className="flex flex-wrap items-center gap-1">
                    <StatusPill active={user.ativo} />
                    {user.aguardandoSenha && <AwaitingPasswordBadge />}
                </div>
            </td>
            {canEdit && (
                <td className="p-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                        {user.aguardandoSenha && onResendInvite && (
                            <TableAction
                                type="resend-invite"
                                onClick={onResendInvite}
                                disabled={Boolean(blockReason) || resending || !user.ativo}
                                disabledReason={blockReason ?? (!user.ativo ? "Usuário inativo: ative-o antes de reenviar o convite" : undefined)}
                            />
                        )}
                        <TableAction type="edit" label="Editar vínculo" onClick={onEdit} disabled={Boolean(blockReason)} disabledReason={blockReason} />
                        <TableAction type="delete" label="Remover vínculo" onClick={onUnlink} disabled={Boolean(blockReason)} disabledReason={blockReason} />
                    </div>
                </td>
            )}
        </motion.tr>
    )
}
