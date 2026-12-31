"use client"

import type { ReactNode } from "react"
import { Activity, FlaskConical, KeyRound, Pause, Pencil, Play, ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Lozenge } from "@/components/zaturno/lozenge"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { CHECK_LABELS, CHECK_RESULT_LABELS, CONNECTION_MODE_LABELS, META_EVENT_LABELS, type CheckResult, type ConnectionMode } from "../../conversions/destinations/meta-whatsapp/constants"
import type { MetaConnectionDto } from "../../conversions/destinations/meta-whatsapp/types"
import { useVerifyMeta } from "../../hooks/useMetaWhatsApp"
import { formatWhen } from "../conversions/ConversionStatus"
import type { MetaConnectionAction } from "./MetaWhatsAppTab"

const MODE = { simulacao: "information", transmissao: "success", pausado: "neutral" } as const satisfies Record<ConnectionMode, string>
const CHECK = { ok: "success", divergente: "danger", nao_comprovado: "warning" } as const satisfies Record<CheckResult, string>

export function MetaConnectionCard({ connection, onAction }: { connection: MetaConnectionDto; onAction: (action: MetaConnectionAction) => void }) {
    const { can } = usePermissions()
    const verify = useVerifyMeta()
    const canConfigure = can("marketing.configure")
    const canSend = can("marketing.manage_sends")
    const { verificacao, atencao, modo } = connection
    const transmitting = modo === "transmissao"
    const runVerify = () =>
        verify.mutate(connection.id, {
            onSuccess: (result) => (result.verificacao?.aprovada ? toast.success("Vínculo confirmado pela Meta") : toast.warning("A Meta não confirmou todos os itens")),
            onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível verificar o vínculo.")),
        })
    return (
        <article className="space-y-3 rounded-lg border p-4" aria-label={connection.nome}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="min-w-0 text-sm font-semibold wrap-anywhere">{connection.nome}</h3>
                {atencao ? <Lozenge appearance="danger">Requer atenção</Lozenge> : <Lozenge appearance={MODE[modo]}>{CONNECTION_MODE_LABELS[modo]}</Lozenge>}
            </div>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <Fact label="Número">{connection.numero ? `${connection.numero.titulo}${connection.numero.ativo ? "" : " (desativado)"}` : "Removido"}</Fact>
                <Fact label="Conta de anúncios">{connection.contaAnuncios}</Fact>
                <Fact label="Conjunto de dados">{connection.datasetId}</Fact>
                <Fact label="Credencial publicitária">{connection.credencialConfigurada ? `Definida em ${formatWhen(connection.credencialEm)}` : "Não definida"}</Fact>
                <Fact label="Eventos">{connection.mapeamentos.length === 0 ? "Nenhum evento ligado" : connection.mapeamentos.map((item) => `${item.eventoNome} → ${META_EVENT_LABELS[item.eventoMeta]}${item.ativo ? "" : " (desativado)"}`).join("; ")}</Fact>
                {connection.ultimoTeste && <Fact label="Último teste">{formatWhen(connection.ultimoTeste.em)}</Fact>}
            </dl>
            {verificacao && (
                <section className="space-y-2" aria-label="Verificação na Meta">
                    <p className="text-xs text-muted-foreground">Verificado em {formatWhen(verificacao.em)}</p>
                    <ul className="space-y-1">
                        {verificacao.itens.map((item) => (
                            <li key={item.chave} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span>{CHECK_LABELS[item.chave]}</span>
                                <Lozenge appearance={CHECK[item.resultado]}>{CHECK_RESULT_LABELS[item.resultado]}</Lozenge>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            {connection.pendencias.length > 0 && (
                <Alert appearance="warning" title={transmitting ? "Os envios estão parados" : "Falta para ativar"}>
                    <ul className="list-disc pl-4">
                        {connection.pendencias.map((item) => (
                            <li key={item}>{item}</li>
                        ))}
                    </ul>
                </Alert>
            )}
            <div className="flex flex-wrap justify-end gap-1">
                {can("marketing.view") && (
                    <Button type="button" size="sm" appearance="subtle" iconBefore={Activity} onClick={() => onAction("diagnostics")}>
                        Diagnóstico
                    </Button>
                )}
                {canConfigure && (
                    <>
                        <Button type="button" size="sm" appearance="subtle" iconBefore={Pencil} onClick={() => onAction("edit")}>
                            Editar
                        </Button>
                        <Button type="button" size="sm" appearance="subtle" iconBefore={KeyRound} onClick={() => onAction("reconnect")}>
                            Reconectar
                        </Button>
                        <Button type="button" size="sm" appearance="subtle" iconBefore={ShieldCheck} isLoading={verify.isPending} onClick={runVerify}>
                            Verificar
                        </Button>
                    </>
                )}
                {canSend && (
                    <>
                        <Button type="button" size="sm" appearance="subtle" iconBefore={FlaskConical} disabled={!verificacao?.aprovada || Boolean(atencao)} onClick={() => onAction("test")}>
                            Testar
                        </Button>
                        <Button type="button" size="sm" iconBefore={transmitting ? Pause : Play} disabled={!transmitting && connection.pendencias.length > 0} onClick={() => onAction("mode")}>
                            {transmitting ? "Pausar" : "Ativar transmissão"}
                        </Button>
                    </>
                )}
            </div>
        </article>
    )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium wrap-anywhere">{children}</dd>
        </div>
    )
}
