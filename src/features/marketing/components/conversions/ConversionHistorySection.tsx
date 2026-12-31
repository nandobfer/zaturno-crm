"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { FlaskConical } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { ErrorState } from "@/components/feedback/ErrorState"
import { ListPagination } from "@/components/ui/list-pagination"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { LOCAL_EVALUATION_NOTICE } from "../../conversions/constants"
import { useLeadConversions } from "../../hooks/useMarketingConversions"
import { ConversionDetailsDialog } from "./ConversionDetailsDialog"
import { ConversionHistoryItem } from "./ConversionHistoryItem"
import { ConversionSimulationDialog } from "./ConversionSimulationDialog"

/** Bloco Conversões da ficha e do lead sem cliente (ZC-95): marcos da oportunidade, do mais recente para o mais antigo. */
export function ConversionHistorySection({ leadId }: { leadId: string }) {
    const [page, setPage] = useState(1)
    const [selected, setSelected] = useState<string | null>(null)
    const [simulating, setSimulating] = useState(false)
    const conversions = useLeadConversions(leadId, page)
    return (
        <div className="space-y-3 rounded-lg border p-3" role="group" aria-labelledby="conversoes-title" {...guideTarget("clientes.conversoes")}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                    <h3 id="conversoes-title" className="text-sm font-semibold">
                        Conversões
                    </h3>
                    <p className="text-xs text-muted-foreground">{LOCAL_EVALUATION_NOTICE}</p>
                </div>
                <Button type="button" size="sm" iconBefore={FlaskConical} onClick={() => setSimulating(true)}>
                    Simular
                </Button>
            </div>
            {conversions.isLoading ? (
                <div className="space-y-2" aria-busy="true">
                    <Skeleton shape="rect" height="3rem" />
                    <Skeleton shape="rect" height="3rem" />
                </div>
            ) : conversions.isError || !conversions.data ? (
                <ErrorState title="Não foi possível carregar as conversões" description={apiErrorMessage(conversions.error, "Tente novamente.")} onRetry={() => void conversions.refetch()} />
            ) : conversions.data.itens.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhuma conversão registrada. Elas aparecem quando acontece um dos eventos configurados em Configurações › Marketing › Conversões.</p>
            ) : (
                <ul className="space-y-2" aria-label="Conversões da oportunidade">
                    <AnimatePresence mode="popLayout" initial={false}>
                        {conversions.data.itens.map((item) => (
                            <motion.li key={item.id} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                <ConversionHistoryItem conversion={item} onOpen={() => setSelected(item.id)} />
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            {conversions.data && conversions.data.total > conversions.data.limit && <ListPagination page={page} pageSize={conversions.data.limit} total={conversions.data.total} onPageChange={setPage} />}
            {selected && <ConversionDetailsDialog leadId={leadId} conversionId={selected} onClose={() => setSelected(null)} />}
            {simulating && <ConversionSimulationDialog leadId={leadId} onClose={() => setSimulating(false)} />}
        </div>
    )
}
