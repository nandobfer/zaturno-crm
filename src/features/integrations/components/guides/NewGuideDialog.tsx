"use client"

import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { Combobox } from "@/components/zaturno/combobox"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { guideCreateSchema } from "@/features/guides/schemas"
import { useCreateGuide, useGuideRoutes } from "@/features/guides/hooks/useGuidesAdmin"
import { routeOptionLabel } from "./route-options"

interface NewGuideDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onCreated: (id: string) => void
}

type FormValues = { rota: string; titulo: string }

/** Novo guia (ZC-24): a tela vem do seletor com busca (catálogo das telas logadas); uma tela só tem um guia. */
export function NewGuideDialog({ open, onOpenChange, onCreated }: NewGuideDialogProps) {
    const routes = useGuideRoutes(open)
    const create = useCreateGuide()
    const form = useForm<FormValues>({ resolver: zodResolver(guideCreateSchema), mode: "onChange", defaultValues: { rota: "", titulo: "" } })
    const options = (routes.data ?? []).map((route) => ({ value: route.padrao, label: routeOptionLabel(route), description: route.guiaId ? "Já tem guia" : route.padrao, disabled: Boolean(route.guiaId) }))

    const submit = form.handleSubmit(async (values) => {
        const created = await create.mutateAsync(values).catch(() => null)
        if (!created) return
        form.reset()
        onOpenChange(false)
        onCreated(created.id)
    })

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title="Novo guia"
            description="Escolha a tela. O guia nasce inativo, com um rascunho para você editar e publicar."
            footer={
                <>
                    <Button type="button" appearance="subtle" onClick={() => onOpenChange(false)}>
                        Cancelar
                    </Button>
                    <Button type="button" appearance="primary" isLoading={create.isPending} onClick={() => void submit()}>
                        Criar guia
                    </Button>
                </>
            }
        >
            <form className="flex flex-col gap-200" onSubmit={(event) => void submit(event)} noValidate>
                <Controller
                    control={form.control}
                    name="rota"
                    render={({ field, fieldState }) => (
                        <Combobox
                            label="Tela"
                            placeholder="Digite para buscar a tela"
                            options={options}
                            value={field.value || undefined}
                            onValueChange={(value) => {
                                field.onChange(value ?? "")
                                const route = routes.data?.find((item) => item.padrao === value)
                                if (route && !form.getValues("titulo")) form.setValue("titulo", route.titulo, { shouldValidate: true })
                            }}
                            isLoading={routes.isLoading}
                            emptyText="Nenhuma tela encontrada"
                            error={fieldState.error?.message}
                            required
                        />
                    )}
                />
                <TextField label="Título do guia" maxLength={80} isRequired {...form.register("titulo")} error={form.formState.errors.titulo?.message} />
            </form>
        </Modal>
    )
}
