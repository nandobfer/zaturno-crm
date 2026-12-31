"use client"

import type { UseQueryResult } from "@tanstack/react-query"
import { Activity } from "lucide-react"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Alert } from "@/components/zaturno/alert"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import type { MetaDiagnosticsDto } from "../../conversions/destinations/meta-whatsapp/types"
import { formatWhen } from "../conversions/ConversionStatus"

const COUNTERS: ReadonlyArray<[keyof NonNullable<MetaDiagnosticsDto["marcos"]>, string]> = [
    ["total", "Resultados"],
    ["simulados", "Simulados"],
    ["aceitos", "Recebidos pela Meta"],
    ["pendentes", "Na fila"],
    ["aguardando", "Aguardando comprovação"],
    ["bloqueados", "Bloqueados"],
    ["expirados", "Fora do prazo"],
    ["falhas", "Com falha"],
    ["incertos", "Para conferir"],
]

/** Diagnóstico de um vínculo com a Meta, dos dois conectores; quem chama traz a consulta. */
export function DiagnosticsDialog({ nome, diagnostics, onClose }: { nome: string; diagnostics: UseQueryResult<MetaDiagnosticsDto>; onClose: () => void }) {
    const { data } = diagnostics
    return (
        <Modal open onOpenChange={(open) => !open && onClose()} icon={Activity} title={`Diagnóstico de ${nome}`} description="Últimos 30 dias, das oportunidades que você acessa. Recebido não quer dizer atribuído ao anúncio.">
            {diagnostics.isLoading ? (
                <Skeleton shape="rect" height="12rem" />
            ) : diagnostics.isError || !data ? (
                <ErrorState title="Não foi possível carregar o diagnóstico" description={apiErrorMessage(diagnostics.error, "Tente novamente.")} onRetry={() => void diagnostics.refetch()} />
            ) : !data.marcos ? (
                <Alert appearance="information">Os resultados aparecem para quem acessa o funil.</Alert>
            ) : (
                <div className="space-y-4 text-sm">
                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {COUNTERS.map(([key, label]) => (
                            <div key={key} className="rounded-lg border p-3">
                                <dt className="text-xs text-muted-foreground">{label}</dt>
                                <dd className="text-lg font-semibold tabular-nums">{data.marcos![key]}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="text-xs text-muted-foreground">{data.ultimaTransmissaoEm ? `Último envio em ${formatWhen(data.ultimaTransmissaoEm)}.` : "Nenhum envio neste período."}</p>
                    {data.impedimentos.length > 0 && (
                        <ul className="space-y-2" aria-label="Impedimentos mais comuns">
                            {data.impedimentos.map((item) => (
                                <li key={item.codigo} className="rounded-lg border p-3">
                                    <p className="flex justify-between gap-3 font-medium">
                                        <span>{item.texto}</span>
                                        <span className="tabular-nums">{item.quantidade}</span>
                                    </p>
                                    {item.orientacao && <p className="text-xs text-muted-foreground">{item.orientacao}</p>}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </Modal>
    )
}
