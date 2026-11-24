"use client"

import { useState } from "react"
import { AppointmentVisitAction } from "@/features/visits/components/AppointmentVisitAction"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { useRouter } from "next/navigation"
import { CalendarClock, FileText, Pencil, UserRound, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { getColor } from "@/lib/constants/color-palette"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useAgendaAccess } from "../hooks/useAgendaAccess"
import { useCancelAppointment, useReassignAppointment } from "../hooks/useAppointmentMutations"
import type { AppointmentDto } from "../types"
import { appointmentHistoryRows } from "../utils/history"
import { hourLabel, longDayLabel } from "../utils/format"
import { HistoryList } from "./HistoryList"

interface AppointmentDetailsDialogProps {
    item: AppointmentDto | null
    onOpenChange: (open: boolean) => void
    onEdit: (item: AppointmentDto) => void
}

/**
 * Detalhes do compromisso: quando, cliente, responsável, observações e histórico; Editar (ícone de
 * lápis no topo, à esquerda do X), Repassar (equipe), Cancelar e Abrir a ficha.
 */
export function AppointmentDetailsDialog({ item, onOpenChange, onEdit }: AppointmentDetailsDialogProps) {
    return (
        <Dialog open={item !== null} onOpenChange={onOpenChange}>
            {/* Foco inicial no próprio diálogo, não no lápis (o primeiro focável): senão a dica "Editar compromisso" abre sozinha. */}
            <DialogContent
                className="max-w-lg focus:outline-none"
                onOpenAutoFocus={(event) => {
                    event.preventDefault()
                    ;(event.currentTarget as HTMLElement | null)?.focus()
                }}
            >
                {item && <Details key={item.id} item={item} onClose={() => onOpenChange(false)} onEdit={onEdit} />}
            </DialogContent>
        </Dialog>
    )
}

function Details({ item, onClose, onEdit }: { item: AppointmentDto; onClose: () => void; onEdit: (item: AppointmentDto) => void }) {
    const router = useRouter()
    const slug = useCompanySlug()
    const { canSeeTeam } = useAgendaAccess()
    const members = useCompanyMembers(canSeeTeam)
    const cancel = useCancelAppointment()
    const reassign = useReassignAppointment()
    const [confirming, setConfirming] = useState(false)
    const { data: me } = useCurrentUser()
    const [motivo, setMotivo] = useState("")

    return (
        <div className="space-y-4">
            <TooltipProvider delayDuration={150}>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Editar compromisso"
                            className="absolute right-10 top-2 h-8 w-8 text-muted-foreground hover:text-foreground"
                            onClick={() => {
                                onClose()
                                onEdit(item)
                            }}
                        >
                            <Pencil className="h-4 w-4" aria-hidden />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>Editar compromisso</TooltipContent>
                </Tooltip>
            </TooltipProvider>
            <DialogHeader className="pr-20">
                <DialogTitle className="flex items-center gap-2">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: getColor(item.cor).hex }} aria-hidden />
                    {item.tipoNome} · {item.clientNome}
                </DialogTitle>
                <DialogDescription className="flex items-center gap-1.5 first-letter:uppercase">
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                    {longDayLabel(item.data)}, das {hourLabel(item.inicio)} às {hourLabel(item.fim)}
                </DialogDescription>
            </DialogHeader>
            <div className="flex items-center gap-2 text-sm">
                <UserRound className="h-4 w-4 text-muted-foreground" aria-hidden />
                {canSeeTeam ? (
                    <Select
                        value={item.responsavelId}
                        onValueChange={(id) => reassign.mutate({ item, responsavelId: id, responsavelNome: members.data?.find((member) => member.id === id)?.nome ?? null })}
                    >
                        <SelectTrigger aria-label="Responsável" className="h-8 w-full">
                            <SelectValue placeholder={item.responsavelNome ?? "Responsável"}>{item.responsavelNome ?? "Responsável"}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                            {(members.data ?? []).map((member) => (
                                <SelectItem key={member.id} value={member.id}>
                                    {member.nome}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                ) : (
                    <span>{item.responsavelNome ?? "Responsável sem acesso"}</span>
                )}
            </div>
            {item.observacoes && <p className="whitespace-pre-wrap rounded-md bg-muted/40 p-3 text-sm">{item.observacoes}</p>}
            <div className="max-h-48 overflow-y-auto pr-1">
                <HistoryList rows={appointmentHistoryRows(item.historico)} />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => router.push(`/${slug}/clientes/${item.clientId}`)}>
                    <FileText className="mr-1.5 h-4 w-4" aria-hidden /> Abrir a ficha
                </Button>
                {/* Visita planejada (issue #51): só o responsável faz o check-in (o servidor confere). */}
                {item.tipo === "visita" && item.responsavelId === me?._id && <AppointmentVisitAction item={item} />}
                <Button type="button" variant="outline" size="sm" className="text-destructive" onClick={() => setConfirming(true)}>
                    <XCircle className="mr-1.5 h-4 w-4" aria-hidden /> Cancelar compromisso
                </Button>
            </div>
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Cancelar compromisso?"
                description={`${item.tipoNome} com ${item.clientNome} sai da Agenda. O cancelamento fica no histórico.`}
                confirmLabel="Cancelar compromisso"
                variant="destructive"
                onConfirm={() => {
                    cancel.mutate({ item, motivo: motivo.trim() || undefined })
                    setConfirming(false)
                    onClose()
                }}
            >
                <Textarea aria-label="Motivo (opcional)" placeholder="Motivo (opcional)" maxLength={300} value={motivo} onChange={(event) => setMotivo(event.target.value)} />
            </ConfirmDialog>
        </div>
    )
}
