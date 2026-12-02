"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Avatar } from "@/components/zaturno/avatar"
import { listContainer, listItem } from "@/components/motion/presets"
import { UserActions, UserCompanies, UserRoles, UserStatus, type UserListViewProps } from "./user-row-parts"

/**
 * Lista de usuários em cards, abaixo de 768 px (ZC-57): nome, e-mail e situação no topo, perfis e empresas abaixo e
 * Editar/Excluir no canto, com os mesmos bloqueios da tabela. Sem rolagem lateral.
 */
export function UserCards({ users, companyName, canEdit, userId, onEdit, onDelete, onResendInvite, resendingId }: UserListViewProps) {
    const reduceMotion = useReducedMotion()
    return (
        <motion.ul variants={listContainer} initial="hidden" animate="visible" className="flex flex-col gap-2" aria-label="Usuários">
            <AnimatePresence initial={false}>
                {users.map((user) => (
                    <motion.li key={user.id} variants={listItem} exit="exit" layout={reduceMotion ? false : "position"} className="flex flex-col gap-2 rounded-md border p-3" data-testid="user-card">
                        <div className="flex items-start gap-3">
                            <Avatar name={user.nome} src={user.fotoUrl || undefined} size="md" isDecorative />
                            <div className="min-w-0 flex-1">
                                <p className="break-words text-sm font-medium">{user.nome}</p>
                                <p className="break-all text-xs text-muted-foreground">{user.email}</p>
                            </div>
                            <UserStatus user={user} />
                        </div>
                        <UserRoles user={user} />
                        <p className="break-words text-xs text-muted-foreground">
                            <span className="font-medium text-default">Empresas: </span>
                            <UserCompanies user={user} companyName={companyName} />
                        </p>
                        {canEdit && (
                            <div className="border-t pt-2">
                                <UserActions user={user} userId={userId} onEdit={onEdit} onDelete={onDelete} onResendInvite={onResendInvite} resendingId={resendingId} />
                            </div>
                        )}
                    </motion.li>
                ))}
            </AnimatePresence>
        </motion.ul>
    )
}
