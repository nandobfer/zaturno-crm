"use client"

import { useEffect, useRef } from "react"
import { AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"
import { useConnectWhatsAppWebInstance } from "../../../../hooks/useWhatsAppWebInstances"
import { PairingCodeConnect } from "./PairingCodeConnect"
import { QrConnect } from "./QrConnect"
import type { ConnectMode } from "./wizard-steps"

interface ConnectStepProps {
    instance: WhatsAppWebInstanceDto
    mode: ConnectMode
    onChangeMode: () => void
}

/**
 * Etapa 3: conectar. No QR, o primeiro código é pedido ao entrar; a cada leitura a Evolution avisa por webhook e a tela
 * acompanha por tempo real e pela consulta a cada 8 s. Conflito de número (já conectado em outra instância ou na Meta)
 * aparece com o motivo.
 */
export function ConnectStep({ instance, mode, onChangeMode }: ConnectStepProps) {
    const connect = useConnectWhatsAppWebInstance(instance.id)
    const requested = useRef(false)
    const { mutate } = connect
    const needsQr = mode === "qr" && !instance.qr && !instance.qrLimitReached
    useEffect(() => {
        if (!needsQr || requested.current) return
        requested.current = true
        mutate({ mode: "qr" })
    }, [needsQr, mutate])

    const qr = instance.qr?.mode === "qr" ? instance.qr : null
    const pairingCode = instance.qr?.mode === "pairing" ? instance.qr.pairingCode : null
    return (
        <div className="space-y-4">
            {instance.conflito && (
                <p role="alert" className="flex items-start gap-2 rounded-md border border-danger bg-danger/10 px-3 py-2 text-xs text-danger">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {instance.conflito}
                </p>
            )}
            {mode === "qr" ? (
                <QrConnect qr={qr} limitReached={instance.qrLimitReached} pending={connect.isPending} onGenerate={() => connect.mutate({ mode: "qr" })} />
            ) : (
                <PairingCodeConnect code={pairingCode} pending={connect.isPending} onRequest={(numero) => connect.mutate({ mode: "pairing", numero })} />
            )}
            <div className="flex justify-center">
                <Button type="button" variant="link" size="sm" onClick={onChangeMode}>
                    {mode === "qr" ? "Prefiro usar um código de pareamento" : "Prefiro ler um QR code"}
                </Button>
            </div>
        </div>
    )
}
