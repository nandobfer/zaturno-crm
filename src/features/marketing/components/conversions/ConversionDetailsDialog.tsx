"use client"

import type { ReactNode } from "react"
import { Activity } from "lucide-react"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { DELIVERY_STATUS_LABELS, FACT_LABELS, REVISION_KIND_LABELS, REVISION_REASON_LABELS, SIMULATION_NOTICE } from "../../conversions/constants"
import type { ConversionDetailDto } from "../../conversions/types"
import { useLeadConversion } from "../../hooks/useMarketingConversions"
import { conversionName } from "./ConversionHistoryItem"
import { ConversionStatus, formatMoney, formatWhen, Impediments } from "./ConversionStatus"

/** Diagnóstico de uma conversão: regra usada, origem autorizada, impedimentos, correções e tentativas. */
export function ConversionDetailsDialog({ leadId, conversionId, onClose }: { leadId: string; conversionId: string; onClose: () => void }) {
    const conversion = useLeadConversion(leadId, conversionId)
    const data = conversion.data
    return (
        <Modal open onOpenChange={(open) => !open && onClose()} icon={Activity} title={data ? conversionName(data) : "Conversão"} description={SIMULATION_NOTICE}>
            {conversion.isLoading ? (
                <Skeleton shape="rect" height="14rem" />
            ) : conversion.isError || !data ? (
                <ErrorState title="Não foi possível carregar a conversão" description={apiErrorMessage(conversion.error, "Tente novamente.")} onRetry={() => void conversion.refetch()} />
            ) : (
                <Details data={data} />
            )}
        </Modal>
    )
}

function Details({ data }: { data: ConversionDetailDto }) {
    const valor = formatMoney(data)
    return (
        <div className="space-y-4 text-sm">
            <div className="space-y-2">
                <ConversionStatus status={data.situacao} />
                <Impediments items={data.impedimentos} />
                {data.proximaTentativaEm && <p className="text-xs text-muted-foreground">Próxima avaliação a partir de {formatWhen(data.proximaTentativaEm)}.</p>}
            </div>
            <dl className="grid grid-cols-1 gap-3 rounded-lg border p-3 sm:grid-cols-2">
                <Fact label="Acontecimento">{FACT_LABELS[data.acontecimento]}</Fact>
                <Fact label="Origem do fato">{data.origemFato}</Fact>
                <Fact label="Aconteceu em">{formatWhen(data.ocorridaEm)}</Fact>
                {data.previstaPara && <Fact label="Compromisso previsto para">{formatWhen(data.previstaPara)}</Fact>}
                {valor && <Fact label="Valor">{valor}</Fact>}
                <Fact label="Origem publicitária">{data.origemPublicitaria ?? "Não disponível"}</Fact>
                <Fact label="Regra usada">{data.eventos.map((event) => `${event.nome} (versão ${event.versao})`).join(", ")}</Fact>
            </dl>
            <section className="space-y-2" aria-labelledby="conversao-revisoes">
                <h3 id="conversao-revisoes" className="text-xs font-semibold text-muted-foreground">
                    Histórico comercial
                </h3>
                <ol className="space-y-2">
                    {data.revisoes.map((item) => {
                        const amount = formatMoney(item)
                        return (
                            <li key={item.numero} className="rounded-lg border p-3 text-xs">
                                <p className="font-medium">
                                    {REVISION_KIND_LABELS[item.tipo]} · {REVISION_REASON_LABELS[item.motivo]}
                                </p>
                                <p className="text-muted-foreground">
                                    {formatWhen(item.ocorridaEm)}
                                    {amount ? ` · ${amount}` : ""}
                                </p>
                            </li>
                        )
                    })}
                </ol>
            </section>
            <section className="space-y-2" aria-labelledby="conversao-tentativas">
                <h3 id="conversao-tentativas" className="text-xs font-semibold text-muted-foreground">
                    Avaliações
                </h3>
                {data.tentativas.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nenhuma avaliação disponível.</p>
                ) : (
                    <ul className="space-y-1 text-xs text-muted-foreground">
                        {data.tentativas.map((item) => (
                            <li key={`${item.revisao}-${item.numero}`}>
                                {formatWhen(item.em)} · {DELIVERY_STATUS_LABELS[item.resultado]}
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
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
