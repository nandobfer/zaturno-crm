"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, TriangleAlert } from "lucide-react"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { useGuideDetail } from "@/features/guides/hooks/useGuidesAdmin"
import { GuideContentPreview } from "./GuideContentPreview"
import { GuideEditor } from "./GuideEditor"
import { GuideHistory } from "./GuideHistory"
import { GuideStatusControls } from "./GuideStatusControls"
import { GuideVersionModal } from "./GuideVersionModal"

/** Um guia (ZC-24): situação, aviso de elemento não encontrado, editor (ou leitura), histórico e "Ver" de uma versão. */
export function GuideDetailView({ id, canEdit, onBack }: { id: string; canEdit: boolean; onBack: () => void }) {
    const query = useGuideDetail(id)
    const [viewing, setViewing] = useState<number | null>(null)
    const detail = query.data

    return (
        <div className="flex flex-col gap-300">
            <div>
                <Button type="button" size="sm" appearance="subtle" iconBefore={ArrowLeft} onClick={onBack}>
                    Todos os guias
                </Button>
            </div>
            <AnimatePresence mode="wait" initial={false}>
                {query.isLoading ? (
                    <motion.div key="loading">
                        <Skeleton shape="rect" height="20rem" />
                    </motion.div>
                ) : query.isError || !detail ? (
                    <motion.div key="error">
                        <ErrorState title="Não foi possível carregar o guia" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                    </motion.div>
                ) : (
                    <motion.div key={`ok-${detail.id}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }} className="flex flex-col gap-300">
                        <Card title={detail.vigente?.conteudo.titulo ?? detail.rascunho?.titulo ?? detail.rotaTitulo} description={`${detail.rotaTitulo} · ${detail.rota}`} actions={<GuideStatusControls detail={detail} canEdit={canEdit} />}>
                            <AnimatePresence initial={false}>
                                {detail.alvosAusentes.length > 0 && (
                                    <motion.div key="ausentes" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mb-200 overflow-hidden">
                                        <Alert appearance="warning" title="Elemento não encontrado na última verificação">
                                            <ul className="mt-050 list-disc pl-300">
                                                {detail.alvosAusentes.map((item) => (
                                                    <li key={item.alvo}>
                                                        <TriangleAlert className="mr-1 inline h-3 w-3" aria-hidden />
                                                        {item.caminho}
                                                        {item.passos.length ? ` (passo ${item.passos.join(", ")})` : ""} — visto {item.vezes} vez(es)
                                                    </li>
                                                ))}
                                            </ul>
                                        </Alert>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                            {canEdit && !detail.arquivado ? (
                                <GuideEditor key={`${detail.id}-${detail.rev}`} detail={detail} />
                            ) : detail.vigente || detail.rascunho ? (
                                <GuideContentPreview rota={detail.rota} content={(detail.vigente?.conteudo ?? detail.rascunho)!} />
                            ) : null}
                        </Card>
                        <Card title="Histórico de versões" description="Versões publicadas não mudam. Tornar ativa reativa a versão sem criar outra e não mostra o guia de novo a quem já viu.">
                            <GuideHistory detail={detail} canEdit={canEdit && !detail.arquivado} onView={setViewing} />
                        </Card>
                    </motion.div>
                )}
            </AnimatePresence>
            {detail && <GuideVersionModal guideId={detail.id} rota={detail.rota} versao={viewing} onClose={() => setViewing(null)} />}
        </div>
    )
}
