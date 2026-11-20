"use client"

import { AnimatePresence, motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AlertTriangle, CloudOff } from "lucide-react"
import { cn } from "@/lib/utils"
import { useSourceStatus } from "../../hooks/useSourceStatus"

const fmt = (iso: string) => format(new Date(iso), "dd/MM 'às' HH:mm", { locale: ptBR })

/**
 * Aviso discreto da situação da fonte dos clientes nas telas que usam dado dela (lista de clientes,
 * ficha): amarelo com a fonte restrita, vermelho quando está fora,
 * e a última sincronização que falhou. Tudo certo — ou empresa sem fonte com painéis — não mostra nada.
 */
export function SourceStatusNotice({ className }: { className?: string }) {
    const { data } = useSourceStatus()
    const notices: Array<{ key: string; tone: "amber" | "red"; text: string }> = []
    if (data?.ativo && data.estado !== "ok" && data.mensagem) {
        notices.push({ key: `estado-${data.estado}`, tone: data.estado === "fora" ? "red" : "amber", text: data.mensagem })
    }
    if (data?.ativo && data.falha) {
        const since = data.sincronizadoEm ? ` Os clientes do ${data.fonte} são de ${fmt(data.sincronizadoEm)}.` : ""
        notices.push({ key: "falha", tone: "amber", text: `A sincronização de ${fmt(data.falha.em)} falhou: ${data.falha.erro}${since}` })
    }

    return (
        <AnimatePresence initial={false}>
            {notices.map((notice) => {
                const Icon = notice.tone === "red" ? CloudOff : AlertTriangle
                return (
                    <motion.div
                        key={notice.key}
                        role="status"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2 }}
                        className={cn(
                            "flex items-start gap-2 rounded-md border px-3 py-2 text-xs",
                            notice.tone === "red"
                                ? "border-[color-mix(in_oklab,var(--sp-text-danger)_35%,transparent)] bg-danger text-danger"
                                : "border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning text-warning",
                            className,
                        )}
                    >
                        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span>{notice.text}</span>
                    </motion.div>
                )
            })}
        </AnimatePresence>
    )
}
