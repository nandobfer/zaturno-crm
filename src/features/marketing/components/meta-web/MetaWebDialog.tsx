"use client"

import { MonitorSmartphone } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, type Resolver } from "react-hook-form"
import { toast } from "sonner"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { webConnectionCreateSchema, webConnectionUpdateSchema, type WebConnectionCreateData, type WebConnectionCreateInput } from "../../conversions/destinations/meta-web/schemas"
import type { MetaWebConnectionDto } from "../../conversions/destinations/meta-web/types"
import { useCreateMetaWeb, useMetaWebOptions, useUpdateMetaWeb } from "../../hooks/useMetaWeb"
import { MetaWebEventMapping } from "./MetaWebEventMapping"
import { MetaWebSiteFields } from "./MetaWebSiteFields"

export type MetaWebFormInput = Omit<WebConnectionCreateInput, "credencial"> & { credencial?: string; revisao?: number }
export type MetaWebFormData = Omit<WebConnectionCreateData, "credencial"> & { credencial?: string; revisao?: number }

type RowError = { eventoId?: { message?: string }; eventoMeta?: { message?: string } } | undefined

export function MetaWebDialog({ connection, onClose }: { connection: MetaWebConnectionDto | null; onClose: () => void }) {
    const options = useMetaWebOptions()
    const create = useCreateMetaWeb()
    const update = useUpdateMetaWeb()
    const form = useForm<MetaWebFormInput, unknown, MetaWebFormData>({
        // Cada operação usa o mesmo schema da sua rota.
        resolver: zodResolver(connection ? webConnectionUpdateSchema : webConnectionCreateSchema) as unknown as Resolver<MetaWebFormInput, unknown, MetaWebFormData>,
        mode: "onChange",
        defaultValues: {
            nome: connection?.nome ?? "",
            contaAnuncios: connection?.contaAnuncios ?? "",
            empresaMetaId: connection?.empresaMetaId ?? "",
            datasetId: connection?.datasetId ?? "",
            siteIds: connection?.sites.map((site) => site.id) ?? [],
            semSite: connection?.semSite ?? true,
            pixel: connection?.pixel ?? { modo: "ausente", pixelId: null },
            mapeamentos: connection?.mapeamentos.map(({ eventoMeta, eventoId }) => ({ eventoMeta, eventoId })) ?? [],
            ...(connection ? { revisao: connection.revisao } : { credencial: "" }),
        },
    })
    const { errors, isDirty } = form.formState
    const pending = create.isPending || update.isPending
    const mappingErrors = errors.mapeamentos as (RowError[] & { message?: string; root?: { message?: string } }) | undefined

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
            icon={MonitorSmartphone}
            title={connection ? `Editar ${connection.nome}` : "Novo vínculo"}
            description="Use ativos que já existem no Gerenciador de Negócios da empresa."
            footer={
                <>
                    <Button type="button" disabled={pending} onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="submit" form="meta-web-form" appearance="primary" disabled={Boolean(connection) && !isDirty} isLoading={pending}>
                        {connection ? "Salvar alterações" : "Cadastrar vínculo"}
                    </Button>
                </>
            }
        >
            <form id="meta-web-form" className="space-y-4" noValidate autoComplete="off" onSubmit={(event) => void submit(event)}>
                {connection?.modo === "transmissao" && <Alert appearance="warning">Trocar a conta, a empresa, o conjunto de dados ou o Pixel pausa a transmissão até você verificar e ativar de novo.</Alert>}
                {options.isError && (
                    <Alert
                        appearance="danger"
                        actions={
                            <Button type="button" appearance="link" onClick={() => void options.refetch()}>
                                Tentar novamente
                            </Button>
                        }
                    >
                        Não foi possível carregar os sites e os eventos.
                    </Alert>
                )}
                <div className={FORM_GRID}>
                    <TextField label="Nome do vínculo" isRequired maxLength={60} error={errors.nome?.message} {...form.register("nome")} />
                    <TextField label="ID da conta de anúncios" isRequired inputMode="numeric" error={errors.contaAnuncios?.message} {...form.register("contaAnuncios")} />
                    <TextField label="ID da empresa na Meta" isRequired inputMode="numeric" helperText="Em Configurações do negócio › Informações da empresa." error={errors.empresaMetaId?.message} {...form.register("empresaMetaId")} />
                    <TextField label="ID do conjunto de dados" isRequired inputMode="numeric" error={errors.datasetId?.message} {...form.register("datasetId")} />
                </div>
                {!connection && (
                    <TextField label="Token publicitário" isRequired type="password" autoComplete="new-password" helperText="É só para os anúncios: não use o token do atendimento. Fica cifrado e não volta a aparecer." error={errors.credencial?.message} {...form.register("credencial")} />
                )}
                <MetaWebSiteFields form={form} sites={options.data?.sites ?? []} isLoading={options.isLoading} />
                <Controller
                    control={form.control}
                    name="mapeamentos"
                    render={({ field }) => (
                        <MetaWebEventMapping
                            events={options.data?.eventos ?? []}
                            isLoading={options.isLoading}
                            value={field.value}
                            onChange={field.onChange}
                            error={mappingErrors?.message ?? mappingErrors?.root?.message}
                            errorAt={(index) => mappingErrors?.[index]?.eventoMeta?.message ?? mappingErrors?.[index]?.eventoId?.message}
                        />
                    )}
                />
            </form>
        </Modal>
    )
}
