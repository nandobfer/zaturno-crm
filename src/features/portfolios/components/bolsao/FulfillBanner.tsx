"use client"

import { AnimatePresence, motion } from "framer-motion"
import { UserPlus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { PortfolioRequestDto } from "../../types"

/**
 * Faixa "Atendendo o pedido de {nome}" (issue #88) no Bolsão da tela Carteiras: quantidade e cidades
 * pedidas. O gerente seleciona os clientes e atribui; pode atribuir menos ou mais que o pedido.
 */
export function FulfillBanner({ pedido, onClose }: { pedido: PortfolioRequestDto | null; onClose: () => void }) {
    return (
        <AnimatePresence initial={false}>
            {pedido && (
                <motion.div key={pedido.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                    <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
                        <UserPlus className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                        <span className="min-w-0 flex-1">
                            <span className="font-semibold">Atendendo o pedido de {pedido.solicitanteNome}</span>
                            {pedido.quantidade ? ` · ${pedido.quantidade} ${pedido.quantidade === 1 ? "cliente" : "clientes"}` : ""}
                            {pedido.cidades.length ? ` · ${pedido.cidades.join(", ")}` : ""}
                            <span className="block text-xs text-muted-foreground">Selecione os clientes e clique em “Atribuir a {pedido.solicitanteNome}”. Motivo: {pedido.motivo}</span>
                        </span>
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onClose} aria-label="Sair do atendimento do pedido">
                            <X className="h-4 w-4" aria-hidden />
                        </Button>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
