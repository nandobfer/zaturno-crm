"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { cardMotion } from "@nandobfer/integracoes/react"
import { Card } from "@/components/zaturno/card"
import { integrationPath } from "@/lib/integrations/catalog"
import { SEARCH_ENGINES } from "@/lib/web-search/registry"
import { guideTarget } from "@/features/guides/catalog/targets"

/** Quem usa esta integração como motor de busca na web (`SEARCH_ENGINES`): hoje, o Agente Garimpeiro. */
const USERS = [{ label: "Agente Garimpeiro", description: "Busca empresas na web para prospectar, a cada ciclo da rotina.", href: `${integrationPath("ai")}/agente-garimpeiro` }] as const

/** "Onde é usado" na integração Exa.ai (ZC-71), com o atalho para a configuração do Agente Garimpeiro. */
export function ExaUsageCard() {
    const engine = SEARCH_ENGINES.find((item) => item.integrationId === "exa")
    if (!engine) return null
    return (
        <motion.div {...cardMotion} {...guideTarget("exa.onde-usado")}>
            <Card title="Onde é usado" description={`${engine.label} é um motor de busca na web dos agentes de IA.`}>
                <ul className="divide-y divide-default">
                    {USERS.map((item) => (
                        <li key={item.href} className="flex flex-col gap-050 py-200 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                                <p className="font-medium">{item.label}</p>
                                <p className="text-body-small text-subtle">{item.description}</p>
                            </div>
                            <Link href={item.href} className="shrink-0 font-medium text-link hover:underline">
                                Abrir a configuração
                            </Link>
                        </li>
                    ))}
                </ul>
            </Card>
        </motion.div>
    )
}
