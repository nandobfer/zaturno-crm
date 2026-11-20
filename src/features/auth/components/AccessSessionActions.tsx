"use client"

import { AnimatePresence, motion } from "framer-motion"
import { LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { fadeUp } from "@/components/motion/presets"
import { signOut, useSessionStatus } from "../session-client"

/**
 * Botão Sair das telas de bloqueio (a conta aparece no menu do usuário do cabeçalho). Sem sessão
 * não mostra nada (a 404 de quem está desconectado fica só com "Voltar para o início").
 */
export function AccessSessionActions() {
    const visible = useSessionStatus() === "authenticated"

    return (
        <AnimatePresence initial={false}>
            {visible && (
                <motion.div key="session" variants={fadeUp} initial="hidden" animate="visible" exit="exit" className="flex w-full flex-col items-center gap-3">
                    <Button size="lg" className="mt-1 w-full max-w-xs" onClick={() => void signOut()}>
                        <LogOut aria-hidden />
                        Sair
                    </Button>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
