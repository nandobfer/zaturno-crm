"use client"

import { useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { cardMotion } from "@nandobfer/integracoes/react"
import { Card } from "@/components/zaturno/card"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Select } from "@/components/zaturno/select"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePerfixCompanyRoles } from "../hooks/usePerfix"
import type { PerfixOverviewDto } from "../server/status"
import { PerfixRoleList } from "./PerfixRoleList"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/** Perfis da empresa escolhida no seletor (só leitura), com o atalho para `/<empresa>/perfis`. */
function CompanyRoles({ overview }: { overview: PerfixOverviewDto }) {
    const [companyId, setCompanyId] = useState<string | null>(overview.empresas[0]?.id ?? null)
    const query = usePerfixCompanyRoles(companyId)
    const company = overview.empresas.find((item) => item.id === companyId)

    if (overview.empresas.length === 0) return <EmptyState icon="building-2" title="Nenhuma empresa" description="Os perfis de cada empresa aparecem aqui quando houver empresas cadastradas." />

    return (
        <div className="flex flex-col gap-300">
            <Select
                id="perfix-empresa"
                label="Empresa"
                value={companyId ?? undefined}
                onValueChange={setCompanyId}
                options={overview.empresas.map((item) => ({ value: item.id, label: item.nome }))}
            />
            <AnimatePresence mode="wait" initial={false}>
                {query.isLoading ? (
                    <motion.div key="loading" {...fade}>
                        <Skeleton shape="rect" height="6rem" />
                    </motion.div>
                ) : query.isError || !query.data ? (
                    <motion.div key="error" {...fade}>
                        <ErrorState title="Não foi possível carregar os perfis da empresa" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                    </motion.div>
                ) : query.data.length === 0 ? (
                    <motion.div key="empty" {...fade}>
                        <EmptyState icon="users" title="Nenhum perfil na empresa" description="Os perfis da empresa são preparados no primeiro acesso a ela." />
                    </motion.div>
                ) : (
                    <motion.div key={`roles-${companyId}`} {...fade}>
                        <PerfixRoleList roles={query.data} scopes={overview.escopos} />
                    </motion.div>
                )}
            </AnimatePresence>
            {company && (
                <Link href={`/${company.slug}/perfis`} className="self-start font-medium text-link hover:underline">
                    Gerenciar os perfis de {company.nome}
                </Link>
            )}
        </div>
    )
}

/** Aba "Perfis": os globais na ordem da hierarquia e os de cada empresa, só leitura, com atalhos para editar. */
export function PerfixRolesOverview({ overview }: { overview: PerfixOverviewDto }) {
    return (
        <>
            <motion.div {...cardMotion} {...guideTarget("perfix.perfis.globais")}>
                <Card
                    title="Perfis globais"
                    description="Na ordem da hierarquia: um perfil só gerencia os que estão abaixo dele."
                    actions={
                        <Link href="/administracao/perfis" className="font-medium text-link hover:underline">
                            Gerenciar perfis
                        </Link>
                    }
                >
                    {overview.perfisGlobais.length ? (
                        <PerfixRoleList roles={overview.perfisGlobais} scopes={overview.escopos} />
                    ) : (
                        <EmptyState icon="users" title="Nenhum perfil global" description="Rode o bootstrap do administrador para criar os perfis iniciais." />
                    )}
                </Card>
            </motion.div>
            <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.05 }} {...guideTarget("perfix.perfis.empresa")}>
                <Card title="Perfis por empresa" description="Dentro de uma empresa, os perfis dela substituem os globais de quem tem vínculo com perfil.">
                    <CompanyRoles overview={overview} />
                </Card>
            </motion.div>
        </>
    )
}
