"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Avatar } from "@/components/zaturno/avatar"
import { listContainer, tableRow } from "@/components/motion/presets"
import { UserActions, UserCompanies, UserRoles, UserStatus, type UserListViewProps } from "./user-row-parts"

const TH = "text-left p-3 font-medium text-xs uppercase tracking-wider text-muted-foreground"

/** Lista de usuários em tabela (a partir de 768 px). */
export function UserTable({ users, companyName, canEdit, userId, onEdit, onDelete, onResendInvite, resendingId }: UserListViewProps) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full">
                <thead>
                    <tr className="border-b">
                        <th className={TH}>Usuário</th>
                        <th className={TH}>Perfis</th>
                        <th className={TH}>Empresas</th>
                        <th className={`${TH} w-40`}>Status</th>
                        {canEdit && <th className={`${TH} w-36 text-right`}>Ações</th>}
                    </tr>
                </thead>
                <motion.tbody variants={listContainer} initial="hidden" animate="visible">
                    <AnimatePresence initial={false}>
                        {users.map((user) => (
                            <motion.tr key={user.id} variants={tableRow} exit="exit" className="border-b hover:bg-muted/50">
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
                                    <UserRoles user={user} />
                                </td>
                                <td className="p-3 text-xs text-muted-foreground">
                                    <UserCompanies user={user} companyName={companyName} />
                                </td>
                                <td className="p-3">
                                    <UserStatus user={user} />
                                </td>
                                {canEdit && (
                                    <td className="p-3 text-right">
                                        <UserActions user={user} userId={userId} onEdit={onEdit} onDelete={onDelete} onResendInvite={onResendInvite} resendingId={resendingId} />
                                    </td>
                                )}
                            </motion.tr>
                        ))}
                    </AnimatePresence>
                </motion.tbody>
            </table>
        </div>
    )
}
