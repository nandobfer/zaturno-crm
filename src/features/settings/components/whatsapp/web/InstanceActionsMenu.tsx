"use client"

import { History, LogOut, MoreVertical, Pencil, QrCode, RotateCcw, Settings2, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"

export type InstanceMenuAction = "conectar" | "detalhes" | "renomear" | "reiniciar" | "desconectar" | "sincronizar" | "excluir"

interface InstanceActionsMenuProps {
    instance: WhatsAppWebInstanceDto
    /** `settings.whatsapp.edit` (R3): todas as ações, menos ver os detalhes. */
    canEdit: boolean
    /** Servidor do WhatsApp Web no ar (conectar, reiniciar e sincronizar dependem dele). */
    available: boolean
    onAction: (action: InstanceMenuAction) => void
}

/** Ações da instância (R3: só "Detalhes" para quem apenas vê; o resto exige `settings.whatsapp.edit`). */
export function InstanceActionsMenu({ instance, canEdit, available, onAction }: InstanceActionsMenuProps) {
    const connected = instance.state === "connected"
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Ações de ${instance.titulo}`}>
                    <MoreVertical className="h-4 w-4" aria-hidden />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onAction("detalhes")}>
                    <Settings2 aria-hidden /> Detalhes e opções
                </DropdownMenuItem>
                {canEdit && (
                    <>
                        {!connected && (
                            <DropdownMenuItem disabled={!available || !instance.ativo} onSelect={() => onAction("conectar")}>
                                <QrCode aria-hidden /> {instance.qr || instance.profile ? "Reconectar" : "Conectar"}
                            </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onSelect={() => onAction("renomear")}>
                            <Pencil aria-hidden /> Renomear
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={!available} onSelect={() => onAction("reiniciar")}>
                            <RotateCcw aria-hidden /> Reiniciar
                        </DropdownMenuItem>
                        {connected && (
                            <>
                                <DropdownMenuItem disabled={!available} onSelect={() => onAction("sincronizar")}>
                                    <History aria-hidden /> Sincronizar histórico
                                </DropdownMenuItem>
                                <DropdownMenuItem disabled={!available} onSelect={() => onAction("desconectar")}>
                                    <LogOut aria-hidden /> Desconectar
                                </DropdownMenuItem>
                            </>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => onAction("excluir")}>
                            <Trash2 aria-hidden /> Excluir
                        </DropdownMenuItem>
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
