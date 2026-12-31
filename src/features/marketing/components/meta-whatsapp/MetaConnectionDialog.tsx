"use client"

import { Megaphone } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, type Resolver } from "react-hook-form"
import { toast } from "sonner"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { connectionCreateSchema, connectionUpdateSchema, type ConnectionCreateData, type ConnectionCreateInput } from "../../conversions/destinations/meta-whatsapp/schemas"
import type { MetaConnectionDto } from "../../conversions/destinations/meta-whatsapp/types"
import { useCreateMetaConnection, useMetaConnectionOptions, useUpdateMetaConnection } from "../../hooks/useMetaWhatsApp"
import { MetaEventMapping } from "./MetaEventMapping"

type FormInput = Omit<ConnectionCreateInput, "credencial"> & { credencial?: string; revisao?: number }
type FormData = Omit<ConnectionCreateData, "credencial"> & { credencial?: string; revisao?: number }

/** Erro da lista (`refine`) ou do primeiro evento recusado pelo servidor. */
function mappingError(error: unknown): string | undefined {
    const list = error as { message?: string; root?: { message?: string } } | Array<{ eventoId?: { message?: string } } | undefined> | undefined
    if (Array.isArray(list)) return list.find((item) => item?.eventoId)?.eventoId?.message
    return list?.message ?? list?.root?.message
}

export function MetaConnectionDialog({ connection, onClose }: { connection: MetaConnectionDto | null; onClose: () => void }) {
    const options = useMetaConnectionOptions()
    const create = useCreateMetaConnection()
    const update = useUpdateMetaConnection()
    const form = useForm<FormInput, unknown, FormData>({
        // Cada operação usa o mesmo schema da sua rota.
        resolver: zodResolver(connection ? connectionUpdateSchema : connectionCreateSchema) as unknown as Resolver<FormInput, unknown, FormData>,
        mode: "onChange",
        defaultValues: {
            nome: connection?.nome ?? "",
            whatsappNumberId: connection?.whatsappNumberId ?? "",
            contaAnuncios: connection?.contaAnuncios ?? "",
            datasetId: connection?.datasetId ?? "",
            mapeamentos: connection?.mapeamentos.map(({ eventoMeta, eventoId }) => ({ eventoMeta, eventoId })) ?? [],
            ...(connection ? { revisao: connection.revisao } : { credencial: "" }),
        },
    })
    const { errors, isDirty } = form.formState
    const pending = create.isPending || update.isPending
    const numbers = (options.data?.numeros ?? []).filter((item) => item.ativo || item.id === connection?.whatsappNumberId).map((item) => ({ value: item.id, label: item.ativo ? item.titulo : `${item.titulo} (desativado)` }))

    const submit = form.handleSubmit(async ({ credencial, revisao, ...values }) => {
        try {
            if (connection) await update.mutateAsync({ id: connection.id, revisao: revisao!, ...values })
            else await create.mutateAsync({ ...values, credencial: credencial! })
            toast.success(connection ? "Vínculo atualizado" : "Vínculo cadastrado em simulação")
            onClose()
        } catch (error) {
            if (!applyServerFieldErrors(form.setError, error)) toast.error(apiErrorMessage(error, "Não foi possível salvar o vínculo."))
        }
    })

    return (
        <Modal
            open
            onOpenChange={(open) => !open && !pending && onClose()}
            icon={Megaphone}
            title={connection ? `Editar ${connection.nome}` : "Novo vínculo"}
            description="Use ativos que já existem no Gerenciador de Negócios da empresa."
            footer={
                <>
                    <Button type="button" disabled={pending} onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="submit" form="meta-connection-form" appearance="primary" disabled={Boolean(connection) && !isDirty} isLoading={pending}>
                        {connection ? "Salvar alterações" : "Cadastrar vínculo"}
                    </Button>
                </>
            }
        >
            <form id="meta-connection-form" className="space-y-4" noValidate autoComplete="off" onSubmit={(event) => void submit(event)}>
                {connection?.modo === "transmissao" && <Alert appearance="warning">Trocar o número, a conta ou o conjunto de dados pausa a transmissão até você verificar e ativar de novo.</Alert>}
                {options.isError && (
                    <Alert
                        appearance="danger"
                        actions={
                            <Button type="button" appearance="link" onClick={() => void options.refetch()}>
                                Tentar novamente
                            </Button>
                        }
                    >
                        Não foi possível carregar os números e os eventos.
                    </Alert>
                )}
                {options.data && numbers.length === 0 && <Alert appearance="warning">Cadastre um número oficial em Configurações › WhatsApp. O WhatsApp Web não informa a origem do anúncio.</Alert>}
                <div className={FORM_GRID}>
                    <TextField label="Nome do vínculo" isRequired maxLength={60} error={errors.nome?.message} {...form.register("nome")} />
                    <Controller
                        control={form.control}
                        name="whatsappNumberId"
                        render={({ field }) => <Select label="Número do WhatsApp" isRequired options={numbers} value={field.value} onValueChange={field.onChange} isLoading={options.isLoading} error={errors.whatsappNumberId?.message} />}
                    />
                    <TextField label="ID da conta de anúncios" isRequired inputMode="numeric" error={errors.contaAnuncios?.message} {...form.register("contaAnuncios")} />
                    <TextField label="ID do conjunto de dados" isRequired inputMode="numeric" error={errors.datasetId?.message} {...form.register("datasetId")} />
                </div>
                {!connection && (
                    <TextField label="Token publicitário" isRequired type="password" autoComplete="new-password" helperText="É só para os anúncios: não use nem altera o token do atendimento. Fica cifrado e não volta a aparecer." error={errors.credencial?.message} {...form.register("credencial")} />
                )}
                <Controller
                    control={form.control}
                    name="mapeamentos"
                    render={({ field }) => <MetaEventMapping events={options.data?.eventos ?? []} isLoading={options.isLoading} value={field.value ?? []} onChange={field.onChange} error={mappingError(errors.mapeamentos)} />}
                />
            </form>
        </Modal>
    )
}
