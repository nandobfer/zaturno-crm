"use client"

import { useRef } from "react"
import Link from "next/link"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { motion } from "framer-motion"
import { UserX } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { VirtualStack } from "@/components/crm/virtual-stack"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { DISQUALIFY_ACTION_LABELS } from "../../constants"
import { useGarimpeiroDisqualified } from "../../hooks/useGarimpeiro"
import type { GarimpeiroDisqualifiedDto } from "../../types"

function DisqualifiedRow({ row, slug, index }: { row: GarimpeiroDisqualifiedDto; slug: string; index: number }) {
    return (
        <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15, delay: Math.min(index, 8) * 0.02 }} className="mb-2 rounded-md border p-3 text-sm" data-testid="garimpeiro-disqualified">
            <div className="flex flex-wrap items-center justify-between gap-2">
                {row.clientId ? (
                    <Link href={`/${slug}/clientes/${row.clientId}`} className="font-medium hover:underline">
                        {row.cliente}
                    </Link>
                ) : (
                    <span className="font-medium">{row.cliente}</span>
                )}
                <span className="text-xs text-subtle">{format(new Date(row.em), "dd/MM/yyyy HH:mm", { locale: ptBR })}</span>
            </div>
            <p className="text-xs text-subtle">
                {row.motivo} · {DISQUALIFY_ACTION_LABELS[row.acao].replace("…", "")}
                {row.por && ` · por ${row.por}`}
            </p>
        </motion.div>
    )
}

/** Leads trazidos pelo agente e desqualificados (com o motivo, a ação, quem e quando), do mais recente; virtualizada acima de 50. */
export function DisqualifiedLeadsList() {
    const slug = useCompanySlug()
    const query = useGarimpeiroDisqualified()
    const scrollRef = useRef<HTMLDivElement>(null)
    const rows = query.data?.items ?? []
    const total = query.data?.total ?? 0
    return (
        <Card icon={<UserX />} title="Leads desqualificados" description="Empresas trazidas pelo Agente Garimpeiro que não serviam.">
            {query.isLoading ? (
                <Skeleton shape="rect" height="8rem" />
            ) : query.isError ? (
                <ErrorState title="Não foi possível carregar os desqualificados" onRetry={() => void query.refetch()} />
            ) : rows.length === 0 ? (
                <EmptyState icon="check" title="Nenhum lead desqualificado" description="Quando alguém desqualificar um lead do agente no funil, ele aparece aqui." />
            ) : (
                <div className="space-y-2">
                    {total > rows.length && (
                        <p className="text-xs text-subtle" data-testid="garimpeiro-disqualified-cut">
                            Mostrando os {rows.length} mais recentes de {total} leads desqualificados.
                        </p>
                    )}
                    <div ref={scrollRef} className="max-h-96 overflow-y-auto">
                        <VirtualStack count={rows.length} scrollRef={scrollRef} estimateSize={72} getKey={(index) => rows[index]!.leadId} renderItem={(index) => <DisqualifiedRow row={rows[index]!} slug={slug} index={index} />} />
                    </div>
                </div>
            )}
        </Card>
    )
}
