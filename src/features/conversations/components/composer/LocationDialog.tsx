"use client"

import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { z } from "zod"
import { Building2, MapPin, SendHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CoordinatesInput } from "@/components/crm/coordinates-input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import { locationMessageSchema, type SendMessageInput } from "../../schemas"
import { Field } from "@/components/crm/field"

type LocationForm = z.input<typeof locationMessageSchema>

interface LocationDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSend: (input: SendMessageInput) => void
}

const EMPTY = { tipo: "location", nome: "", endereco: "" } as unknown as LocationForm

/** Enviar localização: atalho com as filiais que têm coordenadas ou preenchimento manual/link do Maps. */
export function LocationDialog({ open, onOpenChange, onSend }: LocationDialogProps) {
    const branches = useCompanyBranches("conversations")
    const withCoordinates = (branches.data ?? []).filter((branch) => branch.latitude !== null && branch.longitude !== null)
    const form = useForm<LocationForm, unknown, z.output<typeof locationMessageSchema>>({ resolver: zodResolver(locationMessageSchema), defaultValues: EMPTY, mode: "onChange" })
    const { register, setValue, watch, formState, reset, handleSubmit } = form
    const latitude = watch("latitude")
    const longitude = watch("longitude")

    useEffect(() => {
        if (open) reset(EMPTY)
    }, [open, reset])

    const setCoordinates = (value: { latitude: number; longitude: number } | null) => {
        setValue("latitude", value?.latitude as number, { shouldValidate: true, shouldDirty: true })
        setValue("longitude", value?.longitude as number, { shouldValidate: true, shouldDirty: true })
    }

    const submit = handleSubmit((values) => {
        onSend(values)
        onOpenChange(false)
    })

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <MapPin className="h-5 w-5 text-emerald-600" aria-hidden /> Enviar localização
                    </DialogTitle>
                    <DialogDescription>Escolha uma filial ou informe o ponto. O cliente recebe o local para abrir no mapa.</DialogDescription>
                </DialogHeader>
                {branches.isLoading ? (
                    <Skeleton className="h-16 w-full" />
                ) : withCoordinates.length > 0 ? (
                    <ul className="grid max-h-40 gap-1 overflow-y-auto" aria-label="Filiais">
                        {withCoordinates.map((branch) => (
                            <li key={branch.id}>
                                <button
                                    type="button"
                                    className="flex w-full items-center gap-3 rounded-lg border border-border px-3 py-2 text-left hover:bg-muted"
                                    onClick={() => {
                                        setValue("nome", branch.nome, { shouldDirty: true })
                                        setValue("endereco", [branch.endereco, branch.cidade && `${branch.cidade}/${branch.uf}`].filter(Boolean).join(" · "), { shouldDirty: true })
                                        setCoordinates({ latitude: branch.latitude!, longitude: branch.longitude! })
                                    }}
                                >
                                    <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                                    <span className="min-w-0">
                                        <span className="block truncate text-sm font-medium">{branch.nome}</span>
                                        <span className="block truncate text-xs text-muted-foreground">{branch.endereco || `${branch.cidade}/${branch.uf}`}</span>
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">Nenhuma filial com coordenadas. Cadastre endereço e coordenadas da filial em Administração › Empresas para usar o atalho.</p>
                )}
                <form onSubmit={submit} className={FORM_GRID} noValidate>
                    <div className="space-y-1.5">
                        <Label htmlFor="location-nome">Nome do local</Label>
                        <Input id="location-nome" placeholder="Ex.: Filial Curitiba" {...register("nome")} />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="location-endereco">Endereço</Label>
                        <Input id="location-endereco" placeholder="Rua, número, cidade" {...register("endereco")} />
                    </div>
                    <Field id="location-coordenadas" label="Coordenadas ou link do Google Maps" error={formState.errors.latitude?.message} className="space-y-1.5 sm:col-span-2">
                        <CoordinatesInput id="location-coordenadas" value={typeof latitude === "number" && typeof longitude === "number" ? { latitude, longitude } : null} onChange={setCoordinates} />
                    </Field>
                    <DialogFooter className="sm:col-span-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={!formState.isValid}>
                            <SendHorizontal aria-hidden /> Enviar
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
