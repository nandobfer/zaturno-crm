"use client"

import { motion } from "framer-motion"
import { Lozenge } from "@/components/zaturno/lozenge"
import type { PerfixRoleDto, PerfixScopeDto } from "../server/status"

/** Perfis na ordem da hierarquia (topo primeiro), só leitura: posição, nome, acesso e escopos restringidos. */
export function PerfixRoleList({ roles, scopes }: { roles: readonly PerfixRoleDto[]; scopes: readonly PerfixScopeDto[] }) {
    const labelOf = (name: string) => scopes.find((scope) => scope.name === name)?.label ?? name
    return (
        <motion.ol initial="hidden" animate="visible" variants={{ visible: { transition: { staggerChildren: 0.03 } } }} className="divide-y divide-default">
            {roles.map((role) => (
                <motion.li
                    key={role.id}
                    variants={{ hidden: { opacity: 0, y: 4 }, visible: { opacity: 1, y: 0 } }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="flex flex-col gap-100 py-200 sm:flex-row sm:items-center"
                >
                    <span className="w-8 shrink-0 text-body-small text-subtle tabular-nums">{role.posicao}º</span>
                    <span className="min-w-0 flex-1 font-medium">{role.nome}</span>
                    <span className="flex flex-wrap items-center gap-100">
                        {!role.ativo && <Lozenge>Inativo</Lozenge>}
                        {role.acessoTotal ? <Lozenge appearance="discovery">Acesso total</Lozenge> : <Lozenge>{`${role.permissoes} permissões`}</Lozenge>}
                        {role.escopos.map((scope) => (
                            <Lozenge key={scope} appearance="information">
                                {labelOf(scope)}
                            </Lozenge>
                        ))}
                    </span>
                </motion.li>
            ))}
        </motion.ol>
    )
}
