"use client"

import { AnimatePresence, motion } from "framer-motion"
import { CheckCheck, UserPlus } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Switch } from "@/components/zaturno/switch"
import { READ_RECEIPT_MODES, type ReadReceiptMode } from "@/features/whatsapp/numbers/constants"
import { READ_RECEIPT_LABELS } from "@/features/whatsapp/numbers/types"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"
import { useSaveInstanceLeads, useSaveInstanceReadReceipt } from "../../../hooks/useWhatsAppWebInstances"

const OPTIONS = READ_RECEIPT_MODES.map((mode) => ({ value: mode, label: READ_RECEIPT_LABELS[mode].label }))

/** Confirmação de leitura e "digitando…" da instância: os mesmos modos e textos dos números da Meta. */
export function InstanceReadReceiptSection({ instance, canEdit }: { instance: WhatsAppWebInstanceDto; canEdit: boolean }) {
    const save = useSaveInstanceReadReceipt(instance.id)
    const current = { confirmacaoLeitura: instance.confirmacaoLeitura, digitando: instance.digitando }
    const change = (patch: Partial<typeof current>) => save.mutate({ ...current, ...patch })
    return (
        <section className="space-y-3 border-t pt-4">
            <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <CheckCheck className="h-4 w-4 text-primary" aria-hidden /> Confirmação de leitura
                </h3>
                <p className="text-xs text-muted-foreground">Quando o cliente vê que a mensagem dele foi lida.</p>
            </div>
            <OptionTabs<ReadReceiptMode>
                options={OPTIONS}
                value={instance.confirmacaoLeitura}
                onChange={(value) => value !== instance.confirmacaoLeitura && change({ confirmacaoLeitura: value })}
                aria-label="Confirmação de leitura"
                disabled={!canEdit || save.isPending}
                className="w-full"
            />
            <AnimatePresence mode="wait" initial={false}>
                <motion.p key={instance.confirmacaoLeitura} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }} className="text-xs text-muted-foreground">
                    {READ_RECEIPT_LABELS[instance.confirmacaoLeitura].description}
                </motion.p>
            </AnimatePresence>
            <Switch
                label="Mostrar “digitando…” ao cliente"
                helperText="Enquanto alguém responde no atendimento, o cliente vê o indicador de digitação."
                checked={instance.digitando}
                onCheckedChange={(checked) => change({ digitando: checked })}
                disabled={!canEdit || save.isPending}
            />
        </section>
    )
}

/**
 * Decisão do dono (25/11/2026): mensagem recebida ao vivo pela instância cria e avança leads — configurável por
 * instância, padrão ligado (igual à Meta). A sincronização do histórico nunca cria lead.
 */
export function InstanceLeadsSection({ instance, canEdit }: { instance: WhatsAppWebInstanceDto; canEdit: boolean }) {
    const save = useSaveInstanceLeads(instance.id)
    return (
        <section className="space-y-2 border-t pt-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
                <UserPlus className="h-4 w-4 text-primary" aria-hidden /> Leads
            </h3>
            <Switch
                label="Criar leads com as mensagens recebidas"
                helperText="Ligado, a mensagem de um cliente cria ou avança o lead como no número da Meta. Desligado, a conversa entra no Atendimento sem mexer no funil."
                checked={instance.criaLeads}
                onCheckedChange={(checked) => save.mutate({ criaLeads: checked })}
                disabled={!canEdit || save.isPending}
            />
        </section>
    )
}
