"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useLegalOverview } from "@/features/legal/hooks/useLegal"
import { useLegalRealtime } from "@/features/legal/hooks/useLegalRealtime"
import { LegalTexts } from "@/features/legal/components/LegalTexts"
import { formatLegalDateTime } from "@/features/legal/utils/format"
import { cardMotion } from "@nandobfer/integracoes/react"
import { LegalHistoryList } from "./LegalHistoryList"
import { LegalTermsEditor } from "./LegalTermsEditor"
import { LegalVersionModal } from "./LegalVersionModal"

/**
 * Integração "Termos e privacidade" (ZC-9, cópia do Ciliar): termos de uso e política de privacidade em Markdown, cada
 * publicação uma versão imutável que todos precisam aceitar; histórico com o texto de cada versão. Sem edição, só a
 * leitura da vigente.
 */
export function LegalTermsCard() {
    const { can } = usePermissions()
    const allowed = can("integrations.termos.view")
    const canEdit = can("integrations.termos.edit")
    const query = useLegalOverview(allowed)
    useLegalRealtime(allowed)
    const [viewing, setViewing] = useState<number | null>(null)
    if (!allowed) return null

    const vigente = query.data?.vigente ?? null
    const description = vigente
        ? `Versão vigente: ${vigente.versao}, publicada em ${formatLegalDateTime(vigente.publicadoEm)}${vigente.publicadoPorNome ? ` por ${vigente.publicadoPorNome}` : ""}. Publicar gera uma nova versão e exige novo aceite de todos.`
        : "Nenhuma versão publicada: o cadastro de novos usuários fica fechado até a primeira publicação. Textos em Markdown."

    return (
        <>
            <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.05 }}>
                <Card title="Termos de uso e política de privacidade" description={query.data ? description : undefined}>
                    <AnimatePresence mode="wait" initial={false}>
                        {query.isLoading ? (
                            <motion.div key="loading">
                                <Skeleton shape="rect" height="24rem" />
                            </motion.div>
                        ) : query.isError || !query.data ? (
                            <motion.div key="error">
                                <ErrorState title="Não foi possível carregar os termos" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                            </motion.div>
                        ) : (
                            <motion.div key={`ok-${vigente?.versao ?? 0}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
                                {canEdit ? (
                                    <LegalTermsEditor key={vigente?.versao ?? 0} vigente={vigente} />
                                ) : vigente ? (
                                    <LegalTexts termosDeUso={vigente.termosDeUso} politicaPrivacidade={vigente.politicaPrivacidade} />
                                ) : (
                                    <p className="text-body text-subtle">Nenhuma versão publicada.</p>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </Card>
            </motion.div>
            {query.data && (
                <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.1 }}>
                    <Card title="Histórico de versões" description="Versões publicadas não mudam; cada aceite registra a versão e a data/hora.">
                        <LegalHistoryList historico={query.data.historico} vigente={vigente?.versao ?? null} onView={setViewing} />
                    </Card>
                </motion.div>
            )}
            <LegalVersionModal versao={viewing} onClose={() => setViewing(null)} />
        </>
    )
}
