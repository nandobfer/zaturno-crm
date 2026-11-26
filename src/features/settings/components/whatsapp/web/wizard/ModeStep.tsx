"use client"

import { motion } from "framer-motion"
import { KeyRound, QrCode } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ConnectMode } from "./wizard-steps"

const MODES: ReadonlyArray<{ id: ConnectMode; title: string; description: string; icon: typeof QrCode }> = [
    { id: "qr", title: "QR code", description: "Leia o código com a câmera do WhatsApp no celular.", icon: QrCode },
    { id: "pairing", title: "Código de pareamento", description: "Digite um código de 8 caracteres no WhatsApp, sem câmera.", icon: KeyRound },
]

/** Etapa 2: como conectar o celular. Escolher já avança. */
export function ModeStep({ onPick }: { onPick: (mode: ConnectMode) => void }) {
    return (
        <div className="grid gap-3 sm:grid-cols-2" role="list">
            {MODES.map(({ id, title, description, icon: Icon }) => (
                <motion.button
                    key={id}
                    type="button"
                    role="listitem"
                    data-mode={id}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    transition={{ duration: 0.15 }}
                    onClick={() => onPick(id)}
                    className={cn("flex flex-col items-start gap-2 rounded-lg border p-4 text-left transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
                >
                    <Icon className="h-6 w-6 text-primary" aria-hidden />
                    <span className="text-sm font-semibold">{title}</span>
                    <span className="text-xs text-muted-foreground">{description}</span>
                </motion.button>
            ))}
        </div>
    )
}
