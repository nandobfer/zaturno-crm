"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Megaphone } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { ORIGIN_KIND_LABELS, ORIGIN_KINDS, PRIMARY_ACTION_NOTICE, type OriginKind } from "../../google-ads/constants"
import { mappingCreateSchema, type MappingCreateData, type MappingCreateInput } from "../../google-ads/schemas"
import type { GoogleAdsDto, GoogleMappingDto } from "../../google-ads/types"
import { useCreateMapping, useUpdateMapping } from "../../hooks/useGoogleAds"
import { ActionLocator } from "./ActionLocator"

const FORM_ID = "marketing-google-mapping-form"
const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/** Liga um evento comercial, de uma origem, a uma ação do Google Ads. Nasce (e volta) em simulação local. */
export function MappingDialog({ data, item, onClose }: { data: GoogleAdsDto; item: GoogleMappingDto | null; onClose: () => void }) {
    const create = useCreateMapping()
    const update = useUpdateMapping()
    // A versão é a dos valores que abriram o diálogo, não a da lista, que muda por baixo.
    const [versao] = useState(item?.versao)
    const connections = data.conexoes.filter((connection) => connection.situacao === "ativa")
    const form = useForm<MappingCreateInput, unknown, MappingCreateData>({
        resolver: zodResolver(mappingCreateSchema),
        mode: "onChange",
        defaultValues: {
            eventoId: item?.evento.id ?? "",
            origem: { tipo: item?.origem.tipo ?? "sites", siteId: item?.origem.siteId ?? null, formId: item?.origem.formId ?? null },
            conexaoId: item?.conexaoId ?? (connections.length === 1 ? connections[0]!.id : ""),
            acaoId: item?.acaoId ?? "",
            ecl: item?.ecl ?? false,
        },
    })
    const { errors, isDirty } = form.formState
    const [conexaoId, acaoId, tipo] = useWatch({ control: form.control, name: ["conexaoId", "acaoId", "origem.tipo"] })
    const connection = connections.find((candidate) => candidate.id === conexaoId)
    const actions = connection?.acoes ?? []
    const action = actions.find((candidate) => candidate.id === acaoId)
    const pending = create.isPending || update.isPending

    const submit = form.handleSubmit(async ({ eventoId, ...values }) => {
        try {
            if (item) await update.mutateAsync({ id: item.id, versao: versao!, ...values })
            else await create.mutateAsync({ eventoId, ...values })
            toast.success(item ? "Vínculo atualizado" : "Vínculo criado em simulação local")
            onClose()
        } catch (error) {
            if (!applyServerFieldErrors(form.setError, error)) toast.error(apiErrorMessage(error, "Não foi possível salvar o vínculo."))
        }
    })

    return (
        <Modal
            open
            size="lg"
            onOpenChange={(open) => !open && !pending && onClose()}
            icon={Megaphone}
            title={item ? `Editar vínculo de ${item.evento.nome}` : "Novo vínculo"}
            description={item?.modo === "transmissao" ? "Mudar a origem, a ação ou os dados enviados desliga o envio até uma nova validação e ativação." : "Vale para os acontecimentos dali em diante. Nada é enviado antes de validar e ativar."}
            footer={
                <>
                    <Button type="button" disabled={pending} onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="submit" form={FORM_ID} appearance="primary" disabled={Boolean(item) && !isDirty} isLoading={pending}>
                        {item ? "Salvar vínculo" : "Criar vínculo"}
                    </Button>
                </>
            }
        >
            <form id={FORM_ID} className="space-y-5" noValidate onSubmit={(event) => void submit(event)}>
                <Controller
                    control={form.control}
                    name="eventoId"
                    render={({ field }) => (
                        <Select label="Evento comercial" isRequired disabled={Boolean(item)} options={data.eventos.map((event) => ({ value: event.id, label: event.ativo ? event.nome : `${event.nome} (desativado)` }))} value={field.value} onValueChange={field.onChange} helperText={item ? "Para outro evento, crie um novo vínculo." : undefined} error={errors.eventoId?.message} />
                    )}
                />
                <div className="space-y-4">
                    <Controller
                        control={form.control}
                        name="origem.tipo"
                        render={({ field }) => (
                            <Select
                                label="Origem"
                                isRequired
                                options={ORIGIN_KINDS.map((value) => ({ value, label: ORIGIN_KIND_LABELS[value], disabled: value !== "sites" && data.sites.length === 0 }))}
                                value={field.value}
                                onValueChange={(value) => form.setValue("origem", { tipo: value as OriginKind, siteId: null, formId: null }, { shouldDirty: true, shouldValidate: false })}
                                helperText="O vínculo mais específico vence: formulário, depois site, depois todos os sites."
                                error={errors.origem?.tipo?.message}
                            />
                        )}
                    />
                    <AnimatePresence initial={false}>
                        {tipo !== "sites" && (
                            <motion.div key={tipo} {...reveal}>
                                {tipo === "site" ? (
                                    <Controller control={form.control} name="origem.siteId" render={({ field }) => <Select label="Site" isRequired options={data.sites.map((site) => ({ value: site.id, label: site.nome }))} value={field.value ?? ""} onValueChange={field.onChange} error={errors.origem?.siteId?.message} />} />
                                ) : (
                                    <Controller
                                        control={form.control}
                                        name="origem.formId"
                                        render={({ field }) => <Select label="Formulário" isRequired options={data.sites.filter((site) => site.formularios.length > 0).map((site) => ({ label: site.nome, options: site.formularios.map((entry) => ({ value: entry.id, label: entry.nome })) }))} value={field.value ?? ""} onValueChange={field.onChange} error={errors.origem?.formId?.message} />}
                                    />
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
                <div className={FORM_GRID}>
                    <Controller
                        control={form.control}
                        name="conexaoId"
                        render={({ field }) => (
                            <Select
                                label="Conexão"
                                isRequired
                                options={connections.map((connection) => ({ value: connection.id, label: connection.rotulo }))}
                                value={field.value}
                                onValueChange={(value) => {
                                    field.onChange(value)
                                    form.setValue("acaoId", "", { shouldDirty: true })
                                    form.setValue("ecl", false)
                                }}
                                error={errors.conexaoId?.message}
                            />
                        )}
                    />
                    <Controller
                        control={form.control}
                        name="acaoId"
                        render={({ field }) => (
                            <Select
                                label="Ação de conversão"
                                isRequired
                                disabled={actions.length === 0}
                                options={actions.map((candidate) => ({ value: candidate.id, label: `${candidate.contaNome} › ${candidate.nome}` }))}
                                value={field.value}
                                onValueChange={(value) => {
                                    field.onChange(value)
                                    if (!actions.find((candidate) => candidate.id === value)?.aceitaContato) form.setValue("ecl", false)
                                }}
                                helperText={action ? `${action.primaria ? "Primária" : "Secundária"} · janela de ${action.janelaDias} dias · conta ${action.umaPorClique ? "uma por clique" : "todas"}` : undefined}
                                error={errors.acaoId?.message}
                            />
                        )}
                    />
                </div>
                {connection && (
                    <ActionLocator
                        key={connection.id}
                        connection={connection}
                        onLocated={(value) => {
                            if (value !== acaoId) form.setValue("ecl", false)
                            form.setValue("acaoId", value, { shouldDirty: true, shouldValidate: true })
                        }}
                    />
                )}
                {action?.primaria && <Alert appearance="warning">{PRIMARY_ACTION_NOTICE}</Alert>}
                <Controller
                    control={form.control}
                    name="ecl"
                    render={({ field }) => (
                        <Checkbox
                            label="Conversões otimizadas para leads"
                            helperText={!action || action.aceitaContato ? "Envia também o telefone do contato, protegido por hash, quando ele autorizou o compartilhamento." : "Indisponível: aceite os termos de dados do cliente e ative o recurso na conta do Google Ads; depois atualize as contas."}
                            checked={field.value ?? false}
                            disabled={!action?.aceitaContato}
                            onCheckedChange={(checked) => field.onChange(checked === true)}
                            error={errors.ecl?.message}
                        />
                    )}
                />
            </form>
        </Modal>
    )
}
