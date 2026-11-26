"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { UsageMetric } from "@/features/integrations/components/usage/UsageMetric"
import { UsageValue } from "@/features/integrations/components/usage/UsageValue"
import { apiErrorMessage } from "@/lib/api"
import type { AiProviderId } from "@/lib/ai/providers"
import { useAiProviderCredits, type AiProviderCreditsDto } from "../../hooks/useAiProviderCredits"
import { formatUsageCost } from "../../usage"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.2 } }

/** Ex.: 1 de 2 chaves responderam; falhou: “Reserva” (motivo). */
export function creditsPartialMessage(keys: AiProviderCreditsDto["keys"]): string {
    const failed = keys.failures.map((failure) => `“${failure.name}” (${failure.message})`).join(", ")
    return `${keys.ok} de ${keys.total} chaves responderam; falhou: ${failed}`
}

/**
 * Saldo de créditos e total já usado do provedor (Vercel AI Gateway), lidos na hora e somados entre
 * todas as chaves cadastradas; a chave que falha fica fora da soma, com aviso. Carregamento e falha
 * são próprios: o resto da aba Consumo continua funcionando.
 */
export function AiCreditsSummary({ provider }: { provider: AiProviderId }) {
    const credits = useAiProviderCredits(provider, true)
    const state = credits.isPending ? "loading" : credits.isError ? "error" : "ready"

    return (
        <section aria-label="Créditos da conta" aria-busy={state === "loading" || undefined}>
            <AnimatePresence mode="wait" initial={false}>
                {state === "loading" && (
                    <motion.div key="loading" {...fade} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Skeleton shape="rect" height="76px" />
                        <Skeleton shape="rect" height="76px" />
                    </motion.div>
                )}
                {state === "error" && (
                    <motion.div key="error" {...fade}>
                        <Alert
                            appearance="warning"
                            title="Não foi possível consultar os créditos"
                            actions={
                                <Button size="sm" appearance="link" onClick={() => void credits.refetch()} isLoading={credits.isFetching}>
                                    Tentar novamente
                                </Button>
                            }
                        >
                            {apiErrorMessage(credits.error, "O Vercel AI Gateway não respondeu.")}
                        </Alert>
                    </motion.div>
                )}
                {state === "ready" && credits.data && (
                    <motion.div key="ready" {...fade} className="space-y-3">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <UsageMetric index={0} label="Saldo de créditos (USD)">
                                <UsageValue value={credits.data.balance} format={formatUsageCost} />
                            </UsageMetric>
                            <UsageMetric index={1} label="Total já usado (USD)">
                                <UsageValue value={credits.data.totalUsed} format={formatUsageCost} />
                            </UsageMetric>
                        </div>
                        <p className="text-body-small text-subtle">Soma de todas as chaves cadastradas. Duas chaves do mesmo time da Vercel contam o mesmo saldo duas vezes.</p>
                        <AnimatePresence initial={false}>
                            {credits.data.keys.failures.length > 0 && (
                                <motion.div key="partial" {...fade}>
                                    <Alert appearance="warning" title="Soma parcial">
                                        {creditsPartialMessage(credits.data.keys)}
                                    </Alert>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                )}
            </AnimatePresence>
        </section>
    )
}
