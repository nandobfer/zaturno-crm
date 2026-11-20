"use client"

import type { ReactNode } from "react"
import { useDropzone } from "react-dropzone"
import { AnimatePresence, motion } from "framer-motion"
import { FileUp } from "lucide-react"

interface ChatDropzoneProps {
    disabled: boolean
    onFiles: (files: File[]) => void
    children: ReactNode
}

/** Soltar arquivos sobre a conversa abre a prévia de envio (como no WhatsApp Web). */
export function ChatDropzone({ disabled, onFiles, children }: ChatDropzoneProps) {
    const { getRootProps, isDragActive } = useDropzone({ noClick: true, noKeyboard: true, disabled, onDrop: (files) => files.length && onFiles(files) })
    return (
        <div {...getRootProps({ className: "relative flex min-h-0 flex-1 flex-col" })}>
            {children}
            <AnimatePresence>
                {isDragActive && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15 }}
                        className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary bg-wa-panel/90 text-sm font-medium text-wa-text"
                    >
                        <FileUp className="h-8 w-8 text-primary" aria-hidden />
                        Solte os arquivos para enviar
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
