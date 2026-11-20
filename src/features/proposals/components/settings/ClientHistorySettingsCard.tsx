"use client"

import { motion } from "framer-motion"
import { History, Lock } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { fadeUp } from "@/components/motion/presets"
import { useSaveSalesSettings, useSalesSettings } from "@/features/sales-settings/hooks/useSalesSettings"

/**
 * Configurações › Vendas: padrão da empresa para o histórico do cliente (aba "Cotações e
 * propostas"). Alterar exige `settings.sales.preferences.edit`; sem ela, somente leitura. Cada
 * usuário pode trocar só para si na própria aba.
 */
export function ClientHistorySettingsCard() {
    const query = useSalesSettings()
    const save = useSaveSalesSettings()
    if (query.isLoading) return <Skeleton className="h-20 w-full" />
    if (!query.data) return null
    const { exibirCanceladas, podeEditar } = query.data
    return (
        <motion.div variants={fadeUp} initial="hidden" animate="visible">
            <Card className="flex items-start gap-3 p-4">
                <History className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1 space-y-1">
                    <p id="client-history-cancelled-label" className="text-sm font-semibold">
                        Exibir e contabilizar cotações e propostas canceladas no histórico do cliente
                    </p>
                    <p className="text-xs text-muted-foreground">
                        Padrão da empresa para a aba “Cotações e propostas” da página do cliente. Cada pessoa pode mudar só para si na própria aba.
                    </p>
                    {!podeEditar && (
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Lock className="h-3.5 w-3.5" aria-hidden /> Somente leitura: você não tem permissão para alterar esta configuração.
                        </p>
                    )}
                </div>
                <Switch
                    aria-labelledby="client-history-cancelled-label"
                    checked={exibirCanceladas}
                    disabled={!podeEditar || save.isPending}
                    onCheckedChange={(value) => save.mutate(value)}
                    data-testid="company-show-cancelled"
                />
            </Card>
        </motion.div>
    )
}
