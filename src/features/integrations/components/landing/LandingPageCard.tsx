"use client"

import { useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { toast } from "sonner"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useFetchLandingVersion, useLandingOverview } from "@/features/landing/hooks/useLanding"
import { useLandingRealtime } from "@/features/landing/hooks/useLandingRealtime"
import { DEFAULT_LANDING_CONTENT } from "@/features/landing/content"
import { formatLegalDateTime } from "@/features/legal/utils/format"
import { cardMotion } from "@nandobfer/integracoes/react"
import { LandingContentEditor, type LandingEditorHandle } from "./LandingContentEditor"
import { LandingHistoryList } from "./LandingHistoryList"
import { LandingVersionModal } from "./LandingVersionModal"
import { LandingVersionPreview } from "./LandingVersionPreview"

/**
 * Integração "Landing Page" (ZC-14, no modelo de Termos e privacidade): textos, ordem e visibilidade das seções e a
 * rede de partículas do início da página de apresentação. Cada publicação é uma versão imutável; qualquer versão pode
 * ser vista e restaurada no rascunho para virar a versão seguinte. Sem permissão de publicar, só a leitura da vigente.
 */
export function LandingPageCard() {
    const { can } = usePermissions()
    const allowed = can("integrations.landing.view")
    const canEdit = can("integrations.landing.edit")
    const query = useLandingOverview(allowed)
    useLandingRealtime(allowed)
    const fetchVersion = useFetchLandingVersion()
    const [viewing, setViewing] = useState<number | null>(null)
    const editor = useRef<LandingEditorHandle>(null)
    const [restoring, setRestoring] = useState<number | null>(null)
    if (!allowed) return null

    const vigente = query.data?.vigente ?? null
    const description = vigente
        ? `Versão vigente: ${vigente.versao}, publicada em ${formatLegalDateTime(vigente.publicadoEm)}${vigente.publicadoPorNome ? ` por ${vigente.publicadoPorNome}` : ""}. Publicar gera uma nova versão, que vale na página na hora.`
        : "Nenhuma versão publicada: a página usa os textos de fábrica. Publicar gera a versão 1."

    const restoreVersion = async (versao: number) => {
        setRestoring(versao)
        try {
            const version = await fetchVersion(versao)
            editor.current?.restore(version)
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível carregar a versão"))
        } finally {
            setRestoring(null)
        }
    }

    return (
        <>
            <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.05 }}>
                <Card title="Página de apresentação" description={query.data ? description : undefined}>
                    <AnimatePresence mode="wait" initial={false}>
                        {query.isLoading ? (
                            <motion.div key="loading">
                                <Skeleton shape="rect" height="24rem" />
                            </motion.div>
                        ) : query.isError || !query.data ? (
                            <motion.div key="error">
                                <ErrorState title="Não foi possível carregar a página de apresentação" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                            </motion.div>
                        ) : (
                            <motion.div key={`ok-${vigente?.versao ?? 0}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
                                {canEdit ? (
                                    <LandingContentEditor key={vigente?.versao ?? 0} ref={editor} vigente={vigente} />
                                ) : (
                                    <LandingVersionPreview content={vigente?.conteudo ?? DEFAULT_LANDING_CONTENT} />
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </Card>
            </motion.div>
            {query.data && (
                <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.1 }}>
                    <Card title="Histórico de versões" description="Versões publicadas não mudam. Restaurar leva o conteúdo ao rascunho, para publicar como versão nova.">
                        <LandingHistoryList historico={query.data.historico} vigente={vigente?.versao ?? null} onView={setViewing} onRestore={canEdit ? (versao) => void restoreVersion(versao) : undefined} restoring={restoring} />
                    </Card>
                </motion.div>
            )}
            <LandingVersionModal
                versao={viewing}
                onClose={() => setViewing(null)}
                onRestore={
                    canEdit
                        ? (version) => {
                              setViewing(null)
                              editor.current?.restore(version)
                          }
                        : undefined
                }
            />
        </>
    )
}
