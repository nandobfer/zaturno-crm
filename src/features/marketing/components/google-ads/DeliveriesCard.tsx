"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Send } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { ErrorState } from "@/components/feedback/ErrorState"
import { ListPagination } from "@/components/ui/list-pagination"
import { Card } from "@/components/zaturno/card"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Select } from "@/components/zaturno/select"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { urlFilterCodecs } from "@/features/cadastros/url-filters"
import { DELIVERY_STATUS_LABELS, FACT_LABELS, type DeliveryStatus } from "../../conversions/constants"
import { GOOGLE_ADS_NOTICE } from "../../google-ads/constants"
import { DELIVERY_PAGE_SIZE, useGoogleDeliveries } from "../../hooks/useGoogleAds"
import { formatWhen } from "../conversions/ConversionStatus"
import { GoogleDelivery } from "./GoogleDelivery"

const ALL = "todas"
/** `atribuido` e `cancelado` nunca acontecem no Google; `enviado` e `aceito` são passagens curtas. */
const FILTERS: readonly DeliveryStatus[] = ["pendente", "aguardando", "simulado", "validado", "processando", "processado", "processado_avisos", "bloqueado", "expirado", "incerto", "falha"]
const DEFAULTS: { situacao: string } = { situacao: "" }
const SCHEMA = { situacao: urlFilterCodecs.string<string>(FILTERS) }
const OPTIONS = [{ value: ALL, label: "Todas" }, ...FILTERS.map((value) => ({ value, label: DELIVERY_STATUS_LABELS[value] }))]

/** Acontecimentos avaliados, validados ou enviados, só dos leads que a pessoa alcança. */
export function DeliveriesCard() {
    const [filters, setFilters] = useUrlFilters(DEFAULTS, SCHEMA)
    const [page, setPage] = useState(1)
    const situacao = FILTERS.find((value) => value === filters.situacao) ?? null
    const query = useGoogleDeliveries(page, situacao)
    const items = query.data?.data ?? []
    const total = query.data?.pagination?.total ?? 0
    return (
        <Card icon={<Send />} title="Envios" description={GOOGLE_ADS_NOTICE} {...guideTarget("marketing.google-envios")}>
            <div className="space-y-4">
                <Select
                    label="Situação"
                    options={OPTIONS}
                    value={situacao ?? ALL}
                    onValueChange={(value) => {
                        setPage(1)
                        setFilters({ situacao: value === ALL ? "" : value })
                    }}
                />
                {query.isLoading ? (
                    <div className="space-y-2" aria-busy="true">
                        <Skeleton shape="rect" height="6rem" />
                        <Skeleton shape="rect" height="6rem" />
                    </div>
                ) : query.isError ? (
                    <ErrorState title="Não foi possível carregar os envios" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                ) : items.length === 0 ? (
                    <EmptyState title="Nenhum envio encontrado" description={situacao ? "Nenhum acontecimento nesta situação." : "Os acontecimentos dos eventos vinculados aparecem aqui, primeiro em simulação local."} />
                ) : (
                    <ul className="space-y-3" aria-label="Envios ao Google Ads">
                        <AnimatePresence mode="popLayout" initial={false}>
                            {items.map((item) => (
                                <motion.li key={item.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="space-y-2 rounded-lg border p-3" aria-label={`Lead ${item.leadCodigo}`}>
                                    <p className="wrap-anywhere text-sm font-medium">
                                        {item.eventos.join(" · ")} <span className="font-normal text-subtle">· lead {item.leadCodigo}</span>
                                    </p>
                                    <p className="text-xs text-subtle">
                                        {FACT_LABELS[item.acontecimento]} em {formatWhen(item.ocorridaEm)}
                                    </p>
                                    <GoogleDelivery delivery={item} />
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                )}
                {total > DELIVERY_PAGE_SIZE && <ListPagination page={page} pageSize={DELIVERY_PAGE_SIZE} total={total} onPageChange={setPage} />}
            </div>
        </Card>
    )
}
