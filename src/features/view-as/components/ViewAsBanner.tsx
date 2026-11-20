"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Eye, MapPin, X } from "lucide-react"
import { useViewAs } from "@nandobfer/perfix/react"

interface ViewAsBannerProps {
    /** O perfil simulado restringe filial e a filial escolhida não é desta empresa. */
    needsBranch: boolean
    onChooseBranch(): void
}

/**
 * Faixa fixa enquanto a aba simula outro perfil/usuário: sem ela, telas em leitura e botões
 * ocultos pareceriam perda de acesso. É também a saída sempre visível.
 */
export function ViewAsBanner({ needsBranch, onChooseBranch }: ViewAsBannerProps) {
    const reduceMotion = useReducedMotion()
    const { state, stop } = useViewAs()

    return (
        <AnimatePresence initial={false}>
            {state && (
                <motion.div
                    key="view-as-banner"
                    role="status"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
                    className="shrink-0 overflow-hidden border-b border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning text-xs text-warning"
                >
                    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-1.5">
                        <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="min-w-0 truncate">
                            Visualizando como <strong className="font-semibold">{state.label.alvo}</strong>
                            {state.label.escolha && !needsBranch && (
                                <>
                                    {" "}
                                    na filial <strong className="font-semibold">{state.label.escolha}</strong>
                                </>
                            )}
                            . Suas ações continuam registradas no seu nome.
                        </span>
                        {needsBranch && (
                            <button
                                type="button"
                                onClick={onChooseBranch}
                                className="flex shrink-0 items-center gap-1 rounded-full bg-warning px-2 py-0.5 font-semibold transition-colors hover:bg-[color-mix(in_oklab,var(--sp-text-warning)_15%,transparent)]"
                            >
                                <MapPin className="h-3 w-3" aria-hidden />
                                Escolha a filial nesta empresa
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={stop}
                            className="flex shrink-0 items-center gap-1 rounded-full border border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] px-2 py-0.5 font-semibold transition-colors hover:bg-[color-mix(in_oklab,var(--sp-text-warning)_15%,transparent)]"
                        >
                            <X className="h-3 w-3" aria-hidden />
                            Sair da simulação
                        </button>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
