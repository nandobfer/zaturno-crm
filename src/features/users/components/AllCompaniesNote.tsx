"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Globe2 } from "lucide-react"

/** Nota da aba "Empresas e filiais": os perfis marcados dão acesso a todas as empresas ativas. */
export function AllCompaniesNote({ visible }: { visible: boolean }) {
    return (
        <AnimatePresence initial={false}>
            {visible && (
                <motion.div
                    key="acesso-todas"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="overflow-hidden"
                >
                    <div
                        role="note"
                        className="flex items-start gap-2 rounded-lg border border-[color-mix(in_oklab,var(--sp-text-information)_35%,transparent)] bg-information px-3 py-2.5 text-xs text-information"
                    >
                        <Globe2 className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                            Pelos perfis selecionados, este usuário acessa <strong>todas as empresas ativas</strong>. Vincule uma empresa
                            apenas para definir as filiais dele nela.
                        </span>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
