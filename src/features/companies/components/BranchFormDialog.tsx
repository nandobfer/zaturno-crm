"use client"

import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import { HelperMessage, Label } from "@/components/zaturno/field"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { CoordinatesInput } from "@/components/crm/coordinates-input"
import { branchInputSchema, UF_LIST, type BranchData, type BranchInput } from "../schemas"
import type { BranchDto } from "../types"
import { useRegions, type CompanyApiTarget } from "../hooks/useCompanies"

interface BranchFormDialogProps {
    target: CompanyApiTarget
    open: boolean
    branch: BranchDto | null
    saving: boolean
    onOpenChange: (open: boolean) => void
    onSubmit: (input: BranchInput) => Promise<unknown>
}

const FORM_ID = "branch-form"

const UF_OPTIONS = UF_LIST.map((uf) => ({ value: uf, label: uf }))

/** "Sem regional": o Select do Radix não aceita valor vazio, então a ausência tem um valor próprio. */
const NO_REGION = "sem-regional"

const empty: BranchInput = { codigo: "", nome: "", cidade: "", uf: "SP", regionalId: null, endereco: "", latitude: null, longitude: null, ativa: true }

export function BranchFormDialog({ target, open, branch, saving, onOpenChange, onSubmit }: BranchFormDialogProps) {
    const form = useForm<BranchInput, unknown, BranchData>({ resolver: zodResolver(branchInputSchema), defaultValues: empty, mode: "onChange" })
    const { register, formState, reset, watch, setValue } = form
    const { data: regions = [] } = useRegions(open ? target : null)
    // Ativas + a atual (mesmo inativa), para não perder o valor ao editar.
    const regionOptions = regions.filter((region) => region.ativa || region.id === branch?.regionalId)
    const latitude = watch("latitude")
    const longitude = watch("longitude")

    useEffect(() => {
        if (open) {
            reset(
                branch
                    ? {
                          codigo: branch.codigo,
                          nome: branch.nome,
                          cidade: branch.cidade,
                          uf: branch.uf as BranchInput["uf"],
                          regionalId: branch.regionalId,
                          endereco: branch.endereco ?? "",
                          latitude: branch.latitude ?? null,
                          longitude: branch.longitude ?? null,
                          ativa: branch.ativa,
                      }
                    : empty,
            )
        }
    }, [open, branch, reset])

    const submit = form.handleSubmit(async (data) => {
        await onSubmit(data)
        onOpenChange(false)
    })

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={branch ? "Editar filial" : "Nova filial"}
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)}>Cancelar</Button>
                    {/* O rodapé do Modal fica fora do <form>: o envio liga pelo atributo form. */}
                    <Button type="submit" form={FORM_ID} appearance="primary" isLoading={saving} disabled={!formState.isValid}>
                        Salvar
                    </Button>
                </>
            }
        >
            <form id={FORM_ID} onSubmit={submit} className="grid gap-4 pb-2 sm:grid-cols-2" noValidate>
                <TextField id="codigo" label="Código" inputClassName="uppercase" error={formState.errors.codigo?.message} {...register("codigo")} />
                <Select
                    id="uf"
                    label="UF"
                    options={UF_OPTIONS}
                    value={watch("uf")}
                    onValueChange={(uf) => setValue("uf", uf as BranchInput["uf"], { shouldDirty: true, shouldValidate: true })}
                />
                <TextField id="branch-nome" label="Nome" className="sm:col-span-2" error={formState.errors.nome?.message} {...register("nome")} />
                <TextField id="cidade" label="Cidade" {...register("cidade")} />
                <Select
                    id="regional"
                    label="Regional"
                    options={[
                        { value: NO_REGION, label: "Sem regional" },
                        ...regionOptions.map((region) => ({ value: region.id, label: `${region.codigo} · ${region.nome}${region.ativa ? "" : " (inativa)"}` })),
                    ]}
                    value={watch("regionalId") ?? NO_REGION}
                    onValueChange={(value) => setValue("regionalId", value === NO_REGION ? null : value, { shouldDirty: true, shouldValidate: true })}
                />
                <TextField
                    id="branch-endereco"
                    label="Endereço"
                    placeholder="Rua, número, bairro"
                    className="sm:col-span-2"
                    error={formState.errors.endereco?.message}
                    {...register("endereco")}
                />
                <div className="flex flex-col gap-050 sm:col-span-2">
                    <Label htmlFor="branch-coordenadas">Coordenadas</Label>
                    <CoordinatesInput
                        id="branch-coordenadas"
                        value={latitude != null && longitude != null ? { latitude, longitude } : null}
                        onChange={(value) => {
                            setValue("latitude", value?.latitude ?? null, { shouldDirty: true, shouldValidate: true })
                            setValue("longitude", value?.longitude ?? null, { shouldDirty: true, shouldValidate: true })
                        }}
                    />
                    <HelperMessage>Opcional. Permite enviar a localização da filial pelo atendimento.</HelperMessage>
                </div>
                <Checkbox
                    label="Filial ativa"
                    className="sm:col-span-2"
                    checked={watch("ativa")}
                    onCheckedChange={(checked) => setValue("ativa", checked === true, { shouldDirty: true })}
                />
            </form>
        </Modal>
    )
}
