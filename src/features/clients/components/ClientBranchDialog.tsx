"use client"

import { useEffect } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Info } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { TextArea } from "@/components/zaturno/textarea"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import { BRANCH_CHANGE_REASON_MAX, clientBranchChangeSchema, type ClientBranchChange } from "../schemas"
import type { ClientDetailDto } from "../types"
import { useChangeClientBranch } from "../hooks/useClientMutations"

interface ClientBranchDialogProps {
    client: ClientDetailDto
    open: boolean
    onOpenChange: (open: boolean) => void
}

/** "Alterar filial": a nova filial (qualquer ativa da empresa) e o motivo, no mesmo schema da API. */
export function ClientBranchDialog({ client, open, onOpenChange }: ClientBranchDialogProps) {
    const branches = useCompanyBranches("transfer")
    const change = useChangeClientBranch(client.id)
    const form = useForm<ClientBranchChange>({ resolver: zodResolver(clientBranchChangeSchema), defaultValues: { filialId: "", motivo: "" }, mode: "onChange" })
    const { errors } = form.formState
    const motivo = useWatch({ control: form.control, name: "motivo" }) ?? ""
    const options = (branches.data ?? []).filter((branch) => branch.id !== client.filialId)

    useEffect(() => {
        if (open) form.reset({ filialId: "", motivo: "" })
    }, [open, form])

    const submit = form.handleSubmit(async (values) => {
        await change.mutateAsync(values)
        onOpenChange(false)
    })

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            icon="building-2"
            title="Alterar filial"
            description={`Filial atual: ${client.filialNome ?? "sem filial"}. A troca fica no histórico do cliente com o motivo.`}
            className="max-w-lg"
        >
            <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4 pb-300">
                <Controller
                    control={form.control}
                    name="filialId"
                    render={({ field }) => (
                        <Select
                            id="client-branch-new"
                            label="Nova filial"
                            placeholder="Selecione a nova filial"
                            options={options.map((branch) => ({ value: branch.id, label: `${branch.codigo} · ${branch.nome} (${branch.uf})` }))}
                            value={field.value || ""}
                            onValueChange={field.onChange}
                            isLoading={branches.isLoading}
                            loadingLabel="Carregando filiais…"
                            error={errors.filialId?.message}
                        />
                    )}
                />
                <div className="space-y-1">
                    <TextArea id="client-branch-reason" label="Motivo da alteração" error={errors.motivo?.message} rows={3} placeholder="Ex.: cliente passou a ser atendido pela loja de Cascavel" {...form.register("motivo")} />
                    <p className="text-right text-xs tabular-nums text-subtlest">
                        {motivo.trim().length}/{BRANCH_CHANGE_REASON_MAX}
                    </p>
                </div>
                <p className="flex gap-2 rounded-lg border border-default bg-neutral p-2.5 text-xs text-subtle">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>
                        Contatos, leads e conversas do cliente passam para a nova filial.
                        {client.externo ? ` A sincronização com o ${client.externo.fonte} deixa de alterar a filial deste cliente.` : ""}
                    </span>
                </p>
                <div className="flex justify-end gap-100 max-sm:flex-col-reverse">
                    <Button onClick={() => onOpenChange(false)} disabled={change.isPending}>
                        Cancelar
                    </Button>
                    <Button type="submit" appearance="primary" isLoading={change.isPending} disabled={!form.formState.isValid}>
                        Alterar filial
                    </Button>
                </div>
            </form>
        </Modal>
    )
}
