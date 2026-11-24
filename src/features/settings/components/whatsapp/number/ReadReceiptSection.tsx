"use client"

import { AnimatePresence, motion } from "framer-motion"
import { CheckCheck } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Switch } from "@/components/zaturno/switch"
import { READ_RECEIPT_MODES, type ReadReceiptMode } from "@/features/whatsapp/numbers/constants"
import { READ_RECEIPT_LABELS, type WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { useSaveReadReceipt } from "../../../hooks/useWhatsAppSettings"

const OPTIONS = READ_RECEIPT_MODES.map((mode) => ({ value: mode, label: READ_RECEIPT_LABELS[mode].label }))

/** Quando o CRM confirma a leitura (tracinhos azuis) e se mostra "digitando…" ao cliente, por número; vale na hora (resposta otimista). */
export function ReadReceiptSection({ number, canEdit }: { number: WhatsAppNumberDto; canEdit: boolean }) {
    const save = useSaveReadReceipt(number.id)
    const current = { confirmacaoLeitura: number.confirmacaoLeitura, digitando: number.digitando }
    const change = (patch: Partial<typeof current>) => save.mutate({ ...current, ...patch })

    return (
        <section className="space-y-3 border-t pt-4">
            <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <CheckCheck className="h-4 w-4 text-primary" aria-hidden /> Confirmação de leitura
                </h2>
                <p className="text-xs text-muted-foreground">Quando o cliente vê que a mensagem dele foi lida.</p>
            </div>
            <OptionTabs<ReadReceiptMode>
                options={OPTIONS}
                value={number.confirmacaoLeitura}
                onChange={(value) => value !== number.confirmacaoLeitura && change({ confirmacaoLeitura: value })}
                aria-label="Confirmação de leitura"
                disabled={!canEdit}
                className="w-full"
            />
            <AnimatePresence mode="wait" initial={false}>
                <motion.p
                    key={number.confirmacaoLeitura}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15 }}
                    className="text-xs text-muted-foreground"
                >
                    {READ_RECEIPT_LABELS[number.confirmacaoLeitura].description}
                </motion.p>
            </AnimatePresence>
            <Switch
                label="Mostrar “digitando…” ao cliente"
                helperText="Enquanto alguém responde no atendimento, o cliente vê o indicador de digitação."
                checked={number.digitando}
                onCheckedChange={(checked) => change({ digitando: checked })}
                disabled={!canEdit}
            />
            {!canEdit && <p className="text-xs text-muted-foreground">Você pode ver, mas não alterar a confirmação de leitura.</p>}
        </section>
    )
}
