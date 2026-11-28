"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Check, Copy } from "lucide-react"
import { toast } from "sonner"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextField } from "@/components/zaturno/text-field"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { MetaWebhookStatusDto } from "@/features/whatsapp/meta/webhook-status-dto"
import { useMetaWebhookStatus } from "../../hooks/useMetaWebhookStatus"
import { cardMotion } from "@nandobfer/integracoes/react"
import { IconAction } from "../IconAction"

const RESULT_LABEL: Record<string, string> = {
    processado: "Processado",
    descartado: "Descartado (nenhum item aplicável, ex.: número não cadastrado)",
    erro: "Recebido com erro em algum item (ver o debug)",
}

const when = (value: string) => format(new Date(value), "dd/MM/yyyy HH:mm:ss", { locale: ptBR })

function WebhookDetails({ status }: { status: MetaWebhookStatusDto }) {
    const [copied, setCopied] = useState(false)
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(status.url)
            setCopied(true)
            toast.success("Endereço copiado")
            setTimeout(() => setCopied(false), 1500)
        } catch {
            toast.error("Não foi possível copiar o endereço")
        }
    }
    const last = status.ultimoEvento
    return (
        <div className="flex flex-col gap-4">
            <div className="flex items-end gap-1">
                <TextField id="meta-webhook-url" label="Endereço do webhook (cadastre na Meta)" className="flex-1" inputClassName="font-mono text-xs" value={status.url} readOnly />
                <IconAction
                    label="Copiar endereço"
                    className="h-9 w-9"
                    onClick={() => void copy()}
                    icon={
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.span key={copied ? "ok" : "copy"} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ duration: 0.15 }} className="inline-flex">
                                {copied ? <Check className="size-4 text-icon-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                            </motion.span>
                        </AnimatePresence>
                    }
                />
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                    <dt className="text-xs font-semibold text-muted-foreground">Último evento</dt>
                    <dd>{last ? `${when(last.em)} · ${RESULT_LABEL[last.resultado] ?? last.resultado}` : "Nenhum evento recebido ainda"}</dd>
                    {last?.detalhe && <dd className="text-xs text-muted-foreground">{last.detalhe}</dd>}
                </div>
                <div>
                    <dt className="text-xs font-semibold text-muted-foreground">Último processado</dt>
                    <dd>{last?.processadoEm ? when(last.processadoEm) : "—"}</dd>
                </div>
                {status.assinaturaInvalida && (
                    <div className="sm:col-span-2">
                        <dt className="text-xs font-semibold text-muted-foreground">Recusados por assinatura inválida (aproximado)</dt>
                        <dd>
                            cerca de {status.assinaturaInvalida.total.toLocaleString("pt-BR")} · último em {when(status.assinaturaInvalida.em)}
                        </dd>
                        <dd className="text-xs text-muted-foreground">Contados em lotes de até 1 minuto; recusas muito recentes podem ainda não aparecer.</dd>
                    </div>
                )}
            </dl>
        </div>
    )
}

/** Cartão "Webhook" da integração Meta: endereço para cadastrar na Meta (somente leitura) e a situação do último evento. */
export function MetaWebhookCard() {
    const { can } = usePermissions()
    const allowed = can("integrations.meta.view")
    const query = useMetaWebhookStatus(allowed)
    if (!allowed) return null
    return (
        <motion.div {...cardMotion} transition={{ ...cardMotion.transition, delay: 0.05 }}>
            <Card title="Webhook" description="Endereço que a Meta chama com mensagens, status e eventos de template e de conta. Use o token de verificação abaixo no cadastro.">
                <AnimatePresence mode="wait" initial={false}>
                    {query.isLoading ? (
                        <motion.div key="loading">
                            <Skeleton shape="rect" height="5rem" />
                        </motion.div>
                    ) : query.isError || !query.data ? (
                        <motion.div key="error">
                            <ErrorState title="Não foi possível carregar o webhook" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                        </motion.div>
                    ) : (
                        <motion.div key="details" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
                            <WebhookDetails status={query.data} />
                        </motion.div>
                    )}
                </AnimatePresence>
            </Card>
        </motion.div>
    )
}
