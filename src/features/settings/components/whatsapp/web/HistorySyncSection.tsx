"use client"

import { AnimatePresence, motion } from "framer-motion"
import { History, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { WhatsAppWebHistorySyncDto, WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"
import { useStartWhatsAppWebHistorySync, useWhatsAppWebHistorySync } from "../../../hooks/useWhatsAppWebInstances"

/** Texto do progresso da sincronização (puro, coberto por teste). */
export function historySyncText(sync: WhatsAppWebHistorySyncDto): string {
    const imported = `${sync.conversas} ${sync.conversas === 1 ? "conversa" : "conversas"} e ${sync.mensagens} ${sync.mensagens === 1 ? "mensagem" : "mensagens"} importadas`
    if (sync.status === "concluida") return imported
    if (sync.status === "falhou") return `A sincronização parou: ${sync.erro ?? "tente novamente"}. ${imported} até aqui.`
    const total = sync.totalConversas ? ` (conversa ${Math.min(sync.conversaAtual + 1, sync.totalConversas)} de ${sync.totalConversas})` : ""
    return `Sincronizando${total}… ${imported} até agora.`
}

/**
 * "Sincronizar histórico": importa as conversas individuais e as mensagens do celular, sem criar leads, sem acionar o
 * agente e sem notificar. Roda por fatias no servidor; o progresso chega por tempo real e por consulta periódica.
 */
export function HistorySyncSection({ instance, canEdit, available }: { instance: WhatsAppWebInstanceDto; canEdit: boolean; available: boolean }) {
    const sync = useWhatsAppWebHistorySync(instance.id)
    const start = useStartWhatsAppWebHistorySync(instance.id)
    const running = sync.data?.status === "pendente" || sync.data?.status === "executando"
    const connected = instance.state === "connected"
    return (
        <section className="space-y-2 border-t pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                        <History className="h-4 w-4 text-primary" aria-hidden /> Histórico
                    </h3>
                    <p className="text-xs text-muted-foreground">Ao conectar, nada do histórico entra no Atendimento. Sincronize para importar as conversas antigas do celular.</p>
                </div>
                {canEdit && (
                    <Button size="sm" variant="outline" onClick={() => start.mutate()} disabled={!connected || !available || running || start.isPending}>
                        {(running || start.isPending) && <Loader2 className="animate-spin" aria-hidden />} Sincronizar histórico
                    </Button>
                )}
            </div>
            {!connected && <p className="text-xs text-muted-foreground">Conecte o celular para sincronizar o histórico.</p>}
            <AnimatePresence mode="wait" initial={false}>
                {sync.data && (
                    <motion.p
                        key={`${sync.data.status}-${sync.data.mensagens}`}
                        role="status"
                        data-sync-status={sync.data.status}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15 }}
                        className={sync.data.status === "falhou" ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
                    >
                        {historySyncText(sync.data)}
                    </motion.p>
                )}
            </AnimatePresence>
        </section>
    )
}
