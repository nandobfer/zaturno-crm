"use client"

import { motion } from "framer-motion"
import { AlertTriangle, QrCode, Smartphone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/zaturno/switch"
import { cn } from "@/lib/utils"
import { guideTarget } from "@/features/guides/catalog/targets"
import { formatPhoneNumber } from "@/features/whatsapp/evolution/phone"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"
import { InstanceActionsMenu, type InstanceMenuAction } from "./InstanceActionsMenu"
import { InstanceStateBadge } from "./InstanceStateBadge"

interface InstanceCardProps {
    instance: WhatsAppWebInstanceDto
    canEdit: boolean
    canSelect: boolean
    available: boolean
    toggling: boolean
    highlighted?: boolean
    onToggle: (ativo: boolean) => void
    onAction: (action: InstanceMenuAction) => void
}

/** Linha da instância: nome, número, estado da conexão, "Ativo" (R3: `settings.whatsapp.select`) e as ações. */
export function InstanceCard({ instance, canEdit, canSelect, available, toggling, highlighted, onToggle, onAction }: InstanceCardProps) {
    const phone = formatPhoneNumber(instance.numero)
    const needsConnection = instance.ativo && instance.state !== "connected"
    return (
        <motion.div
            layout="position"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: instance.ativo ? 1 : 0.7, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            data-instance={instance.id}
            className={cn(
                "flex flex-wrap items-center gap-2 rounded-md border px-3 py-2.5 transition-colors",
                instance.ativo ? "hover:bg-muted/40" : "bg-muted/30",
                highlighted && "ring-2 ring-primary/60",
            )}
            {...guideTarget("whatsapp.web.instancia")}
        >
            <Smartphone className={cn("h-4 w-4 shrink-0", instance.ativo ? "text-primary" : "text-muted-foreground")} aria-hidden />
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{instance.titulo}</p>
                <p className="truncate text-xs text-muted-foreground">
                    {phone ?? "Nenhum celular conectado"}
                    {instance.profile?.name && instance.profile.name !== instance.titulo ? ` · ${instance.profile.name}` : ""}
                </p>
                {instance.conflito && <p className="text-xs text-destructive">{instance.conflito}</p>}
                {!instance.webhook.registrado && (
                    <p className="flex items-center gap-1 text-xs text-warning">
                        <AlertTriangle className="h-3 w-3" aria-hidden /> Recebimento de mensagens não configurado
                    </p>
                )}
            </div>
            <InstanceStateBadge state={instance.state} />
            {needsConnection && canEdit && (
                <Button size="sm" variant="outline" onClick={() => onAction("conectar")} disabled={!available}>
                    <QrCode aria-hidden /> {instance.state === "waiting" ? "Ver QR code" : "Conectar"}
                </Button>
            )}
            <Switch label="Ativo" checked={instance.ativo} onCheckedChange={onToggle} disabled={!canSelect || toggling} />
            <InstanceActionsMenu instance={instance} canEdit={canEdit} available={available} onAction={onAction} />
        </motion.div>
    )
}
