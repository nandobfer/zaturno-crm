"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Button } from "@/components/zaturno/button"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { actionLocateSchema, type ActionLocateData } from "../../google-ads/schemas"
import type { GoogleConnectionDto } from "../../google-ads/types"
import { useLocateGoogleAction } from "../../hooks/useGoogleAds"

/** Busca exata pelo ID que a pessoa vê no Google Ads: distingue ações de mesmo nome e traz a que falta na lista. */
export function ActionLocator({ connection, onLocated }: { connection: GoogleConnectionDto; onLocated: (acaoId: string) => void }) {
    const locate = useLocateGoogleAction()
    const accounts = connection.contas.filter((account) => account.selecionada)
    const form = useForm<ActionLocateData>({ resolver: zodResolver(actionLocateSchema), mode: "onChange", defaultValues: { contaId: accounts.length === 1 ? accounts[0]!.id : "", acaoGoogleId: "" } })
    const { errors } = form.formState

    const search = form.handleSubmit(async (input) => {
        try {
            const { acaoId } = await locate.mutateAsync({ connectionId: connection.id, ...input })
            onLocated(acaoId)
            toast.success("Ação localizada e escolhida")
        } catch (error) {
            if (!applyServerFieldErrors(form.setError, error)) toast.error(apiErrorMessage(error, "Não foi possível localizar a ação."))
        }
    })

    return (
        <div role="group" aria-label="Localizar ação pelo ID" className="space-y-3">
            <div className={FORM_GRID}>
                <Controller control={form.control} name="contaId" render={({ field }) => <Select label="Conta da ação" options={accounts.map((account) => ({ value: account.id, label: account.nome }))} value={field.value} onValueChange={field.onChange} error={errors.contaId?.message} />} />
                <TextField
                    label="ID da ação no Google Ads"
                    inputMode="numeric"
                    autoComplete="off"
                    helperText="Use quando a ação não aparece na lista ou há nomes iguais."
                    error={errors.acaoGoogleId?.message}
                    {...form.register("acaoGoogleId")}
                    onKeyDown={(event) => {
                        // Enter busca a ação em vez de salvar o vínculo.
                        if (event.key !== "Enter") return
                        event.preventDefault()
                        void search()
                    }}
                />
            </div>
            <Button type="button" size="sm" isLoading={locate.isPending} onClick={() => void search()}>
                Localizar ação
            </Button>
        </div>
    )
}
