"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useClientCredit } from "../../hooks/useClientPanels"
import { formatDay, formatMoney, type PanelCardProps } from "./panel-format"

const fade = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/**
 * Crédito do cliente na fonte (na hora): limite, validade e títulos em aberto nas lojas da empresa.
 * Situação e bloqueio vêm com o nome dado pelo provedor; bloqueio que suspende o crédito fica em destaque.
 */
export function ClientCreditCard({ clientId, fonte, legenda }: PanelCardProps) {
    const credit = useClientCredit(clientId, true)
    const data = credit.data
    const overdue = (data?.vencidos?.quantidade ?? 0) > 0

    return (
        <section className="rounded-xl border p-4" aria-labelledby="client-credit-title">
            <div className="mb-3 flex items-baseline justify-between gap-2">
                <h2 id="client-credit-title" className="text-sm font-semibold">Crédito do cliente</h2>
                <span className="text-[11px] text-muted-foreground">{legenda}</span>
            </div>
            <AnimatePresence mode="wait" initial={false}>
                {credit.isLoading ? (
                    <motion.div key="loading" {...fade}>
                        <Skeleton shape="rect" height="6rem" />
                    </motion.div>
                ) : credit.error ? (
                    <motion.div key="error" {...fade}>
                        <ErrorState title="Não foi possível carregar o crédito" description={apiErrorMessage(credit.error, "Tente de novo em alguns minutos.")} onRetry={() => void credit.refetch()} />
                    </motion.div>
                ) : !data?.vinculado ? (
                    <motion.p key="unlinked" {...fade} className="text-xs text-muted-foreground">
                        Este cliente não veio do {fonte} (cadastro ou planilha): o crédito aparece para clientes sincronizados.
                    </motion.p>
                ) : (
                    <motion.div key="content" {...fade} className="space-y-3 text-xs">
                        <dl className="grid grid-cols-2 gap-2">
                            <Item label="Limite de crédito" value={data.limite && data.limite > 0 ? formatMoney(data.limite) : "Nenhum"} />
                            <Item label="Limite válido até" value={formatDay(data.limiteValidoAte)} />
                            <Item
                                label="Títulos vencidos"
                                value={overdue ? `${data.vencidos.quantidade} · ${formatMoney(data.vencidos.valor)}` : "Nenhum"}
                                hint={overdue ? `Vencido desde ${formatDay(data.vencidos.desde)}` : undefined}
                                alert={overdue}
                            />
                            <Item
                                label="Títulos a vencer"
                                value={data.aVencer.quantidade > 0 ? `${data.aVencer.quantidade} · ${formatMoney(data.aVencer.valor)}` : "Nenhum"}
                                hint={data.aVencer.quantidade > 0 ? `Próximo em ${formatDay(data.aVencer.proximo)}` : undefined}
                            />
                            <Item label="Situação do crédito" value={data.situacao ?? "—"} />
                            <Item label="Bloqueio" value={data.bloqueio ?? "—"} alert={data.creditoSuspenso} />
                        </dl>
                    </motion.div>
                )}
            </AnimatePresence>
        </section>
    )
}

function Item({ label, value, hint, alert = false }: { label: string; value: string; hint?: string; alert?: boolean }) {
    return (
        <div className={cn("rounded-lg px-2.5 py-2", alert ? "bg-danger text-danger" : "bg-muted/50")}>
            <dt className="text-[10px] uppercase tracking-wide opacity-70">{label}</dt>
            <dd className="text-sm font-semibold tabular-nums">{value}</dd>
            {hint && <dd className="text-[11px] opacity-80">{hint}</dd>}
        </div>
    )
}
