"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { FlaskConical } from "lucide-react"
import { toast } from "sonner"
import { fadeUp } from "@/components/motion/presets"
import { ErrorState } from "@/components/feedback/ErrorState"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { useMetaForm, useSimulateForm } from "../../hooks/useMetaLeadAds"
import type { MetaSimulationDto } from "../../meta-lead-ads/types"

const SITUATION = { aplicado: "preenche", vazio: "sem resposta", invalido: "resposta inválida" } as const

export function MetaSimulationDialog({ formId, onClose }: { formId: string; onClose: () => void }) {
    const detail = useMetaForm(formId)
    const simulate = useSimulateForm()
    const [answers, setAnswers] = useState<Record<string, string>>({})
    const mapped = detail.data?.perguntas.filter((question) => detail.data.configuracao?.campos.some((item) => item.pergunta === question.chave)) ?? []
    const run = () =>
        simulate.mutate({ id: formId, respostas: mapped.map(({ chave }) => ({ pergunta: chave, valor: answers[chave] ?? "" })) }, { onError: (error) => void toast.error(apiErrorMessage(error, "Não foi possível simular.")) })
    return (
        <Modal
            open
            onOpenChange={(open) => !open && onClose()}
            icon={FlaskConical}
            title="Simular formulário"
            description="Use dados fictícios. Nada é gravado, enviado à Meta nem conta na distribuição."
            size="lg"
            footer={
                <>
                    <Button type="button" onClick={onClose}>
                        Fechar
                    </Button>
                    <Button type="submit" form="meta-simulation" appearance="primary" disabled={!detail.data} isLoading={simulate.isPending}>
                        Simular
                    </Button>
                </>
            }
        >
            {detail.isError ? (
                <ErrorState title="Não foi possível carregar o formulário" description={apiErrorMessage(detail.error, "Tente novamente.")} onRetry={() => void detail.refetch()} />
            ) : !detail.data ? (
                <Skeleton shape="rect" height="12rem" />
            ) : (
                <form
                    noValidate
                    id="meta-simulation"
                    className="space-y-4"
                    onSubmit={(event) => {
                        event.preventDefault()
                        run()
                    }}
                >
                    <div className={FORM_GRID}>
                        {mapped.map((question) => (
                            <TextField key={question.chave} label={question.rotulo} maxLength={500} helperText={question.opcoes.length ? `Opções: ${question.opcoes.join(", ")}` : undefined} value={answers[question.chave] ?? ""} onChange={(event) => setAnswers((current) => ({ ...current, [question.chave]: event.target.value }))} />
                        ))}
                    </div>
                    <AnimatePresence mode="wait">
                        {simulate.data && (
                            <motion.div key={simulate.submittedAt} variants={fadeUp} initial="hidden" animate="visible" exit="exit" role="status">
                                <Result result={simulate.data} />
                            </motion.div>
                        )}
                    </AnimatePresence>
                </form>
            )}
        </Modal>
    )
}

function Result({ result }: { result: MetaSimulationDto }) {
    return (
        <div className="space-y-3 rounded-lg border p-3 text-sm">
            <Alert appearance={result.ok ? "success" : "warning"}>{result.resultado}</Alert>
            <p>
                {result.coluna}
                {result.filial ? ` · ${result.filial}` : ""} · {result.responsavel}
            </p>
            <ul className="space-y-1 text-xs text-muted-foreground" aria-label="Campos">
                {result.campos.map((item) => (
                    <li key={item.pergunta} className="wrap-anywhere">
                        {item.pergunta} → {item.destino}: {SITUATION[item.situacao]}
                    </li>
                ))}
            </ul>
            {result.avisos.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-xs" aria-label="Avisos">
                    {result.avisos.map((notice) => (
                        <li key={notice}>{notice}</li>
                    ))}
                </ul>
            )}
        </div>
    )
}
