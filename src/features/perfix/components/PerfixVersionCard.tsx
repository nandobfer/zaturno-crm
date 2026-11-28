"use client"

import { AnimatePresence, motion } from "framer-motion"
import { ExternalLink } from "lucide-react"
import { cardMotion } from "@nandobfer/integracoes/react"
import { Card } from "@/components/zaturno/card"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePerfixVersion } from "../hooks/usePerfix"
import { describeUpdate, PERFIX_REPOSITORY_URL, PERFIX_UPDATE_HINT, shortRef } from "../version"

/** "Versão em uso": commit fixado, versão do pacote e a verificação de versão nova (GitHub, cache de 1 h). */
export function PerfixVersionCard() {
    const query = usePerfixVersion()
    return (
        <motion.div {...cardMotion} {...guideTarget("perfix.versao")}>
            <Card title="Versão em uso" description="Biblioteca de permissões instalada no CRM (perfis, hierarquia e escopos).">
                <AnimatePresence mode="wait" initial={false}>
                    {query.isLoading ? (
                        <motion.div key="loading">
                            <Skeleton shape="rect" height="3rem" />
                        </motion.div>
                    ) : query.isError || !query.data ? (
                        <motion.div key="error">
                            <ErrorState title="Não foi possível carregar a versão" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                        </motion.div>
                    ) : (
                        <motion.dl key="data" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }} className="grid gap-300 text-body-small sm:grid-cols-2">
                            <div>
                                <dt className="text-subtle">Commit fixado</dt>
                                <dd className="font-mono">{query.data.pinnedRef ? shortRef(query.data.pinnedRef) : "Não identificado"}</dd>
                            </div>
                            <div>
                                <dt className="text-subtle">Versão do pacote</dt>
                                <dd>{query.data.packageVersion ?? "Não identificada"}</dd>
                            </div>
                            <div className="sm:col-span-2">
                                <dt className="text-subtle">Versão nova</dt>
                                <dd className="flex flex-wrap items-center gap-200">
                                    <Lozenge appearance={describeUpdate(query.data.update).tone === "success" ? "success" : describeUpdate(query.data.update).tone === "warning" ? "warning" : "neutral"}>
                                        {describeUpdate(query.data.update).text}
                                    </Lozenge>
                                    <a href={PERFIX_REPOSITORY_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-050 text-link hover:underline">
                                        Repositório <ExternalLink className="size-3.5" aria-hidden />
                                    </a>
                                </dd>
                            </div>
                            <p className="text-subtle sm:col-span-2">{PERFIX_UPDATE_HINT}</p>
                        </motion.dl>
                    )}
                </AnimatePresence>
            </Card>
        </motion.div>
    )
}
