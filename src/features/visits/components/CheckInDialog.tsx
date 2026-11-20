"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2, LocateFixed, MapPin, MapPinOff, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field } from "@/components/crm/field"
import { Textarea } from "@/components/ui/textarea"
import { apiErrorCode, apiErrorDetails, apiErrorMessage } from "@/lib/api"
import { distanceLabel, distanceMeters } from "@/lib/geo/distance"
import { toast } from "sonner"
import { VISIT_IN_PROGRESS_MESSAGE, VISIT_OUT_OF_RADIUS_MESSAGE } from "../constants"
import { EVIDENCE_REQUIRED_MESSAGE, JUSTIFICATION_REQUIRED_MESSAGE } from "../schemas"
import { useGeolocation, type GeolocationState } from "../hooks/useGeolocation"
import { useActiveVisit, useCheckIn } from "../hooks/useVisitActions"
import { useClientVisitSummary, useVisitConfig } from "../hooks/useVisits"
import { VisitPhotosField } from "./VisitPhotosField"

export interface CheckInTarget {
    client: { id: string; nome: string; localizacao?: { latitude: number; longitude: number } | null }
    appointmentId?: string | null
}

interface CheckInDialogProps {
    target: CheckInTarget | null
    onOpenChange: (open: boolean) => void
}

const swap = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.18 } }

/**
 * Check-in (issue #51): pede a localização do aparelho; negada ou indisponível, a foto do local é obrigatória.
 * Com a localização do cliente conhecida, fora do raio exige a justificativa (o aviso mostra a distância). Uma
 * visita aberta por vez. Funciona sem internet (fica "Aguardando envio").
 */
export function CheckInDialog({ target, onOpenChange }: CheckInDialogProps) {
    return (
        <Dialog open={target !== null} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">{target && <CheckInForm key={`${target.client.id}:${target.appointmentId ?? ""}`} target={target} onClose={() => onOpenChange(false)} />}</DialogContent>
        </Dialog>
    )
}

function LocationStatus({ state, onRetry, precisionHint }: { state: GeolocationState; onRetry: () => void; precisionHint: string | null }) {
    const key = state.status
    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.div key={key} {...swap} className="flex items-start gap-3 rounded-md border bg-muted/30 p-3 text-sm" data-testid={`checkin-location-${key}`}>
                {state.status === "locating" && (
                    <>
                        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden />
                        <span>Obtendo a localização do aparelho…</span>
                    </>
                )}
                {state.status === "located" && (
                    <>
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                        <span>
                            Localização obtida{precisionHint ? ` (${precisionHint})` : ""}. A foto do local é opcional.
                        </span>
                    </>
                )}
                {(state.status === "denied" || state.status === "unavailable") && (
                    <>
                        <MapPinOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                        <span className="flex-1">{state.status === "denied" ? "A localização foi negada." : "Não foi possível obter a localização."} Anexe uma foto do local para fazer o check-in.</span>
                        <Button type="button" variant="ghost" size="sm" className="-my-1 shrink-0" onClick={onRetry}>
                            <LocateFixed className="mr-1 h-4 w-4" aria-hidden /> Tentar de novo
                        </Button>
                    </>
                )}
            </motion.div>
        </AnimatePresence>
    )
}

function CheckInForm({ target, onClose }: { target: CheckInTarget; onClose: () => void }) {
    const config = useVisitConfig()
    const { visit: active } = useActiveVisit()
    const geo = useGeolocation()
    const checkIn = useCheckIn()
    const [photos, setPhotos] = useState<Blob[]>([])
    const [justificativa, setJustificativa] = useState("")
    const [submitted, setSubmitted] = useState(false)
    const [serverRadius, setServerRadius] = useState<string | null>(null)

    const coords = geo.state.status === "located" ? geo.state.coords : null
    // Sem a localização no alvo (compromisso da Agenda, Meu dia), busca a do cliente (fica em cache para o raio sem internet).
    const summary = useClientVisitSummary(target.client.id, target.client.localizacao === undefined)
    const summaryLoc = summary.data?.localizacao
    const known = target.client.localizacao ?? (summaryLoc ? { latitude: summaryLoc.latitude, longitude: summaryLoc.longitude } : null)
    const raio = config.data?.raioMetros ?? 300
    // Raio verificado no aparelho com a localização do cliente que ele já conhece (funciona sem internet).
    const distancia = coords && known ? distanceMeters(known, coords) : null
    const outOfRadius = distancia !== null && distancia > raio
    const radiusMessage = outOfRadius ? VISIT_OUT_OF_RADIUS_MESSAGE(distanceLabel(distancia!)) : serverRadius
    const needsPhoto = !coords
    const blocked = active !== null && active.clientId !== target.client.id
    const sameOpen = active !== null && active.clientId === target.client.id

    const photoError = submitted && needsPhoto && photos.length === 0 ? EVIDENCE_REQUIRED_MESSAGE : undefined
    const justificationError = submitted && radiusMessage && !justificativa.trim() ? JUSTIFICATION_REQUIRED_MESSAGE : undefined

    const submit = async () => {
        setSubmitted(true)
        if (blocked || sameOpen) return
        if (needsPhoto && photos.length === 0) return
        if (radiusMessage && !justificativa.trim()) return
        try {
            await checkIn.mutateAsync({ client: target.client, appointmentId: target.appointmentId ?? null, localizacao: coords, justificativa: radiusMessage ? justificativa : undefined, photos })
            onClose()
        } catch (error) {
            // Raio que só o servidor conhecia (localização do cliente gravada depois): pede a justificativa aqui.
            if (apiErrorCode(error) === "VISIT_JUSTIFICATION_REQUIRED") {
                const details = apiErrorDetails<{ distanciaMetros?: number }>(error)
                setServerRadius(details?.distanciaMetros ? VISIT_OUT_OF_RADIUS_MESSAGE(distanceLabel(details.distanciaMetros)) : apiErrorMessage(error))
                return
            }
            toast.error(apiErrorMessage(error, "Não foi possível fazer o check-in. Tente de novo."))
        }
    }

    const precision = coords?.precisao ? `precisão de ${distanceLabel(coords.precisao)}` : null

    return (
        <div className="space-y-4">
            <DialogHeader>
                <DialogTitle>Check-in</DialogTitle>
                <DialogDescription>Visita em {target.client.nome}.</DialogDescription>
            </DialogHeader>
            <AnimatePresence mode="wait" initial={false}>
                {blocked || sameOpen ? (
                    <motion.p key="blocked" {...swap} role="alert" className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        {sameOpen ? "Você já fez o check-in nesta visita. Faça o check-out ao terminar." : VISIT_IN_PROGRESS_MESSAGE(active!.clientNome)}
                    </motion.p>
                ) : (
                    <motion.div key="form" {...swap} className="space-y-4">
                        <LocationStatus state={geo.state} onRetry={geo.retry} precisionHint={precision} />
                        <Field labelClassName="text-xs font-semibold" id="checkin-fotos" label={needsPhoto ? "Foto do local" : "Foto do local (opcional)"} error={photoError}>
                            <VisitPhotosField id="checkin-fotos" value={photos} onChange={setPhotos} invalid={Boolean(photoError)} />
                        </Field>
                        <AnimatePresence initial={false}>
                            {radiusMessage && (
                                <motion.div key="justificativa" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                                    <Field labelClassName="text-xs font-semibold" id="checkin-justificativa" label="Justificativa" hint={radiusMessage} error={justificationError}>
                                        <Textarea id="checkin-justificativa" value={justificativa} onChange={(event) => setJustificativa(event.target.value)} maxLength={500} rows={3} placeholder="Ex.: atendimento na lavoura, a 2 km da sede" />
                                    </Field>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                )}
            </AnimatePresence>
            <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose}>
                    {blocked || sameOpen ? "Fechar" : "Cancelar"}
                </Button>
                {!blocked && !sameOpen && (
                    <Button type="button" onClick={() => void submit()} disabled={checkIn.isPending || geo.state.status === "locating"}>
                        {checkIn.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                        Fazer check-in
                    </Button>
                )}
            </DialogFooter>
        </div>
    )
}
