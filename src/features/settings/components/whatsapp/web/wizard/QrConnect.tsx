"use client"

import { useEffect, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2, QrCode, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { WhatsAppWebQrDto } from "@/features/whatsapp/evolution/types"
import { qrSecondsLeft } from "./wizard-steps"

interface QrConnectProps {
    qr: WhatsAppWebQrDto | null
    limitReached: boolean
    pending: boolean
    onGenerate: () => void
}

/**
 * QR code de conexão (copiado do Opex): a imagem que a Evolution devolve, com a contagem até a renovação e "QR x de y".
 * No fim do limite de QR codes, "Gerar novo QR" pede outra sequência.
 */
export function QrConnect({ qr, limitReached, pending, onGenerate }: QrConnectProps) {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(timer)
    }, [])
    const seconds = qr ? qrSecondsLeft(qr.expiresAt, now) : 0
    const showImage = Boolean(qr && seconds > 0 && qr.base64?.startsWith("data:image/png;base64,"))

    if (limitReached || (!qr && !pending)) {
        return (
            <div className="flex flex-col items-center gap-3 py-4 text-center" data-testid="qr-limit">
                <QrCode className="h-10 w-10 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">{limitReached ? "O limite de QR codes foi atingido sem leitura." : "Gere um QR code para conectar o celular."}</p>
                <Button onClick={onGenerate} disabled={pending}>
                    {pending ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />} {limitReached ? "Gerar novo QR" : "Gerar QR code"}
                </Button>
            </div>
        )
    }
    return (
        <div className="flex flex-col items-center gap-2 py-2">
            <div className="flex size-56 items-center justify-center rounded-lg border bg-white">
                <AnimatePresence mode="wait" initial={false}>
                    {showImage && qr ? (
                        <motion.img key={qr.generatedAt} src={qr.base64!} alt="QR code de conexão do WhatsApp" className="size-56 rounded-lg" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
                    ) : (
                        <motion.span key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Gerando o QR code" />
                        </motion.span>
                    )}
                </AnimatePresence>
            </div>
            <p className="text-sm tabular-nums text-muted-foreground" role="status" data-testid="qr-countdown">
                {qr && seconds > 0 ? `Renova em ${seconds} s · QR ${qr.count} de ${qr.limit}` : "Aguardando um novo QR code…"}
            </p>
        </div>
    )
}
