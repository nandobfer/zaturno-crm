"use client"

import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle } from "lucide-react"
import { useWhatsAppNumberOptions } from "../hooks/useWhatsAppNumberOptions"
import { WhatsAppNumberPicker } from "./WhatsAppNumberPicker"

interface SendingNumberFieldProps {
    value: string | null
    /** Trocar o número limpa o template de quem chama (cada WABA tem os seus). */
    onChange: (numberId: string) => void
    disabled?: boolean
    error?: string
    /** Problema do número gravado (desativado, removido, sem número), vindo do servidor. */
    aviso?: string | null
    label?: string
}

/**
 * "Número de envio" dos envios sem conversa (resumo matinal, lembrete de visita, propostas e cotações; ZC-37): não há
 * número padrão, cada configuração escolhe o seu. O aviso do servidor aparece acima (ex.: "O número de envio
 * configurado está desativado.").
 */
export function SendingNumberField({ value, onChange, disabled, error, aviso, label = "Número de envio" }: SendingNumberFieldProps) {
    const numbers = useWhatsAppNumberOptions()
    return (
        <div className="space-y-2">
            <AnimatePresence initial={false}>
                {aviso && (
                    <motion.p
                        key={aviso}
                        role="alert"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.18 }}
                        className="flex items-start gap-1.5 overflow-hidden rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
                    >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                        {aviso}
                    </motion.p>
                )}
            </AnimatePresence>
            <WhatsAppNumberPicker numbers={numbers.data} isLoading={numbers.isLoading} value={value} onChange={onChange} label={label} disabled={disabled} error={error} />
        </div>
    )
}
