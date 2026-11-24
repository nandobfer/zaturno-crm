"use client"

import { motion } from "framer-motion"
import { Lock, Send } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { OptionTabs } from "@/components/crm/option-tabs"
import { fadeUp } from "@/components/motion/presets"
import { useDocumentSending, useSaveDocumentSending } from "@/features/sales-settings/hooks/useDocumentSending"
import { DOCUMENT_SEND_RULE_OPTIONS } from "@/features/sales-settings/schemas"
import type { DocumentSendingDto } from "@/features/sales-settings/types"
import { SendingNumberField } from "@/features/whatsapp/numbers/components/SendingNumberField"

/**
 * Configurações › Vendas › Envio pelo WhatsApp (ZC-37): não há número padrão, então a empresa escolhe o número de
 * envio das propostas e cotações e a regra para cliente que já tem conversa (a mais recente num número ativo, ou
 * sempre o número de envio). Alterar exige `settings.sales.preferences.edit`.
 */
export function DocumentSendingSettingsCard() {
    const query = useDocumentSending()
    const save = useSaveDocumentSending()
    if (query.isLoading) return <Skeleton className="h-28 w-full" />
    if (!query.data) return null
    const { whatsappNumberId, regra, avisoNumero, podeEditar }: DocumentSendingDto = query.data
    const disabled = !podeEditar || save.isPending
    return (
        <motion.div variants={fadeUp} initial="hidden" animate="visible">
            <Card className="space-y-3 p-4">
                <div className="flex items-start gap-3">
                    <Send className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-semibold">Envio de propostas e cotações pelo WhatsApp</p>
                        <p className="text-xs text-muted-foreground">O número de envio é usado para o cliente sem conversa e, pela regra abaixo, também para quem já conversa com a empresa.</p>
                        {!podeEditar && (
                            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <Lock className="h-3.5 w-3.5" aria-hidden /> Somente leitura: você não tem permissão para alterar esta configuração.
                            </p>
                        )}
                    </div>
                </div>
                <SendingNumberField value={whatsappNumberId} onChange={(next) => save.mutate({ whatsappNumberId: next, regra })} disabled={disabled} aviso={avisoNumero} />
                <div>
                    <p id="document-send-rule" className="mb-1 text-xs font-semibold text-muted-foreground">
                        Cliente que já tem conversa
                    </p>
                    <OptionTabs
                        options={DOCUMENT_SEND_RULE_OPTIONS}
                        value={regra}
                        onChange={(next) => next !== regra && save.mutate({ whatsappNumberId, regra: next })}
                        aria-labelledby="document-send-rule"
                        disabled={disabled}
                        className="w-full"
                    />
                </div>
            </Card>
        </motion.div>
    )
}
