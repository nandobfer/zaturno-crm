"use client"

import { AnimatePresence, motion } from "framer-motion"

export const REJECTED_INPUT_MESSAGE = "Use só números: sinal de menos e letras não são aceitos."

/**
 * Aviso abaixo dos campos `NumberInput` e `MoneyInput` quando o usuário digita ou cola um caractere
 * que o campo recusa (GO-DEV-849): o valor continua o que está no campo, o aviso só mostra que algo
 * ficou de fora. Não é erro de validação (não marca o campo nem impede salvar). A região de status
 * fica sempre no DOM para o leitor de tela anunciar a entrada do aviso.
 */
export function RejectedInputHint({ show }: { show: boolean }) {
    return (
        <div role="status" aria-live="polite">
            <AnimatePresence initial={false}>
                {show && (
                    <motion.p
                        key="recusado"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15 }}
                        className="mt-1 text-xs text-warning"
                    >
                        {REJECTED_INPUT_MESSAGE}
                    </motion.p>
                )}
            </AnimatePresence>
        </div>
    )
}
