"use client"

import type { ReactNode } from "react"
import { Activity } from "lucide-react"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { DELIVERY_STATUS_LABELS, FACT_LABELS, LOCAL_EVALUATION_NOTICE, REVISION_KIND_LABELS, REVISION_REASON_LABELS } from "../../conversions/constants"
import { GOOGLE_ADS_NOTICE } from "../../google-ads/constants"
import type { ConversionDetailDto } from "../../conversions/types"
import { useLeadConversion } from "../../hooks/useMarketingConversions"
import { GoogleDelivery } from "../google-ads/GoogleDelivery"
import { conversionName } from "./ConversionHistoryItem"
import { ConversionDestinations } from "./ConversionDestinations"
import { ConversionStatus, formatMoney, formatWhen, Impediments } from "./ConversionStatus"

/** Diagnóstico de uma conversão: regra usada, origem autorizada, impedimentos, correções e tentativas. */
export function ConversionDetailsDialog({ leadId, conversionId, onClose }: { leadId: string; conversionId: string; onClose: () => void }) {
    const conversion = useLeadConversion(leadId, conversionId)
    const data = conversion.data
    return (
        <Modal open onOpenChange={(open) => !open && onClose()} icon={Activity} title={data ? conversionName(data) : "Conversão"} description={LOCAL_EVALUATION_NOTICE}>
            {conversion.isLoading ? (
                <Skeleton shape="rect" height="14rem" />
            ) : conversion.isError || !data ? (
                <ErrorState title="Não foi possível carregar a conversão" description={apiErrorMessage(conversion.error, "Tente novamente.")} onRetry={() => void conversion.refetch()} />
            ) : (
                <Details leadId={leadId} data={data} />
            )}
        </Modal>
    )
}

function Details({ leadId, data }: { leadId: string; data: ConversionDetailDto }) {
    const names = new Map(data.destinos.map((item) => [item.id, item.conexaoNome]))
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
            <ConversionDestinations leadId={leadId} conversion={data} />
            {data.google.length > 0 && (
                <section className="space-y-2" aria-labelledby="conversao-google">
                    <h3 id="conversao-google" className="text-xs font-semibold text-muted-foreground">
                        Google Ads
                    </h3>
                    <p className="text-xs text-muted-foreground">{GOOGLE_ADS_NOTICE}</p>
                    <ul className="space-y-2">
                        {data.google.map((item) => (
                            <li key={item.id} className="space-y-2 rounded-lg border p-3">
                                <GoogleDelivery delivery={item} />
                                {item.tentativas.length > 0 && (
                                    <ul className="space-y-1 text-xs text-muted-foreground" aria-label="Tentativas">
                                        {item.tentativas.map((attempt) => (
                                            <li key={`${attempt.revisao}-${attempt.numero}`}>
                                                {formatWhen(attempt.em)} · {DELIVERY_STATUS_LABELS[attempt.resultado]}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </li>
                        ))}
                    </ul>
                </section>
            )}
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
                    Avaliações do CRM
                </h3>
                {data.tentativas.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nenhuma avaliação disponível.</p>
                ) : (
                    <ul className="space-y-1 text-xs text-muted-foreground">
                        {data.tentativas.map((item) => (
                            <li key={`${item.processamentoId}-${item.numero}`}>
                                {formatWhen(item.em)} · {DELIVERY_STATUS_LABELS[item.resultado]}
                                {names.has(item.processamentoId) ? ` · ${names.get(item.processamentoId)}` : ""}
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
