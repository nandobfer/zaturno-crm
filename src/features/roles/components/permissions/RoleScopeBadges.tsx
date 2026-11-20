"use client"

import { Tag } from "@/components/zaturno/tag"
import { Tooltip } from "@/components/zaturno/tooltip"
import { scopes } from "@/lib/permissions/scopes"

/**
 * Escopos que o perfil restringe, na ordem de `scopes.ts`, com a explicação no tooltip. Sem
 * escopo: "Sem restrição" (o perfil acessa todas as empresas ativas e vê todos os dados delas).
 */
export function RoleScopeBadges({ escopos }: { escopos?: readonly string[] }) {
    const restritos = scopes.sanitize(escopos ?? [])

    if (restritos.length === 0) {
        return (
            <Tooltip content="Acessa todas as empresas ativas e todos os dados delas" delay={200}>
                <span className="cursor-default text-body-small text-subtle">Sem restrição</span>
            </Tooltip>
        )
    }

    return (
        <div className="flex flex-wrap gap-1">
            {restritos.map((name) => {
                const def = scopes.defs[name]
                return (
                    <Tooltip key={name} content={def.description ?? def.label} delay={200}>
                        <Tag className="cursor-default">{def.label}</Tag>
                    </Tooltip>
                )
            })}
        </div>
    )
}
