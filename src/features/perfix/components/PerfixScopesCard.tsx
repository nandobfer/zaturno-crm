"use client"

import { motion } from "framer-motion"
import { cardMotion } from "@nandobfer/integracoes/react"
import { Card } from "@/components/zaturno/card"
import { Lozenge } from "@/components/zaturno/lozenge"
import { guideTarget } from "@/features/guides/catalog/targets"
import type { PerfixScopeDto } from "../server/status"

/** Escopos de dados definidos pelo CRM (`src/lib/permissions/scopes.ts`), com a dependência entre eles. */
export function PerfixScopesCard({ scopes }: { scopes: readonly PerfixScopeDto[] }) {
    const labelOf = (name: string) => scopes.find((scope) => scope.name === name)?.label ?? name
    return (
        <motion.div {...cardMotion} {...guideTarget("perfix.escopos")}>
            <Card title="Escopos" description="Restrições de dados que um perfil pode ligar. Restringido sem valores, o escopo fica vazio, nunca global.">
                <ul className="divide-y divide-default">
                    {scopes.map((scope) => (
                        <li key={scope.name} className="flex flex-col gap-050 py-200 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                                <p className="font-medium">{scope.label}</p>
                                <p className="text-body-small text-subtle">{scope.description}</p>
                            </div>
                            {scope.requires && <Lozenge appearance="information">{`Exige ${labelOf(scope.requires)}`}</Lozenge>}
                        </li>
                    ))}
                </ul>
            </Card>
        </motion.div>
    )
}
