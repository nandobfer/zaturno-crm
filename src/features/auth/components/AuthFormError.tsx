"use client"

import { AnimatePresence, motion } from "framer-motion"
import { AlertCircle } from "lucide-react"

/** Mensagem de erro da entrada/cadastro, com entrada e saída animadas. */
export function AuthFormError({ message }: { message: string | null }) {
    return (
        <AnimatePresence initial={false}>
            {message && (
                <motion.p
                    key={message}
                    role="alert"
                    data-testid="auth-form-error"
                    className="flex items-start gap-2 rounded-md bg-danger px-3 py-2 text-sm text-danger"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{message}</span>
                </motion.p>
            )}
        </AnimatePresence>
    )
}
