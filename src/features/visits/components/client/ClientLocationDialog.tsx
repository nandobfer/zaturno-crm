"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CoordinatesInput } from "@/components/crm/coordinates-input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field } from "@/components/crm/field"
import type { Coordinates } from "@/lib/geo/maps-link"
import { useCorrectClientLocation } from "../../hooks/useClientLocation"

interface ClientLocationDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    client: { id: string; nome: string }
    current: Coordinates | null
}

/** Corrigir a localização do cliente (quem edita clientes; auditada; issue #51). É ela que o raio do check-in usa. */
export function ClientLocationDialog({ open, onOpenChange, client, current }: ClientLocationDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">{open && <LocationForm client={client} current={current} onClose={() => onOpenChange(false)} />}</DialogContent>
        </Dialog>
    )
}

function LocationForm({ client, current, onClose }: { client: { id: string; nome: string }; current: Coordinates | null; onClose: () => void }) {
    const [value, setValue] = useState<Coordinates | null>(current)
    const [submitted, setSubmitted] = useState(false)
    const save = useCorrectClientLocation(client.id)
    const error = submitted && !value ? "Informe as coordenadas ou cole o link do Google Maps" : undefined
    const submit = async () => {
        setSubmitted(true)
        if (!value) return
        const ok = await save.mutateAsync(value).catch(() => null)
        if (ok) onClose()
    }
    return (
        <div className="space-y-4">
            <DialogHeader>
                <DialogTitle>Localização do cliente</DialogTitle>
                <DialogDescription>{client.nome}. O check-in compara a distância com este ponto.</DialogDescription>
            </DialogHeader>
            <Field labelClassName="text-xs font-semibold" id="cliente-localizacao" label="Coordenadas" error={error} hint='"latitude, longitude" ou um link do Google Maps.'>
                <CoordinatesInput id="cliente-localizacao" value={value} onChange={setValue} aria-invalid={Boolean(error)} />
            </Field>
            <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="button" onClick={() => void submit()} disabled={save.isPending}>
                    {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    Salvar
                </Button>
            </DialogFooter>
        </div>
    )
}
