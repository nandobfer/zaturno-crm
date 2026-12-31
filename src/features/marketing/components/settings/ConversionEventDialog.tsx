"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Target } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"
import { ToggleCard } from "@/components/crm/toggle-card"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { CONVERSION_FACTS, FACT_LABELS, REFERENCE_OF, type ConversionFact } from "../../conversions/constants"
import { EVENT_DESCRIPTION_MAX, EVENT_NAME_MAX, eventCreateSchema, type EventCreateData, type EventCreateInput } from "../../conversions/schemas"
import type { ConversionEventDto } from "../../conversions/types"
import { ruleSummary } from "../../conversions/utils/rule-summary"
import { useCreateEvent, useEventOptions, useUpdateEvent } from "../../hooks/useMarketingEvents"
import type { EventSuggestion } from "./ConversionSuggestions"

export interface EventDialogState {
    /** `null` = evento novo. */
    event: ConversionEventDto | null
    preset?: EventSuggestion
}

const FACT_OPTIONS = CONVERSION_FACTS.map((value) => ({ value, label: FACT_LABELS[value] }))
const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

export function ConversionEventDialog({ state: { event, preset }, onClose }: { state: EventDialogState; onClose: () => void }) {
    const options = useEventOptions(true)
    const create = useCreateEvent()
    const update = useUpdateEvent()
    /** Edição: os valores conferidos esperam a confirmação do resumo. */
    const [review, setReview] = useState<EventCreateData | null>(null)
    const form = useForm<EventCreateInput, unknown, EventCreateData>({
        resolver: zodResolver(eventCreateSchema),
        mode: "onChange",
        defaultValues: {
            nome: event?.nome ?? preset?.nome ?? "",
            descricao: event?.descricao ?? "",
            acontecimento: event?.acontecimento ?? preset?.acontecimento ?? "criacao_lead",
            referencia: event?.referencia ?? null,
            ativo: event?.ativo ?? true,
        },
    })
    const { errors, isDirty } = form.formState
    const [acontecimento, referencia] = useWatch({ control: form.control, name: ["acontecimento", "referencia"] })
    const kind = REFERENCE_OF[acontecimento]
    const list = kind ? (options.data?.[kind] ?? []) : []
    // A opção indisponível só aparece se for a atual, para a pessoa ver o que precisa trocar.
    const choices = list.filter((option) => option.disponivel || option.id === referencia).map((option) => ({ value: option.id, label: option.disponivel ? option.nome : `${option.nome} (indisponível)` }))
    const nameOf = (fact: ConversionFact, id: string | null | undefined) => {
        const reference = REFERENCE_OF[fact]
        return reference ? (options.data?.[reference].find((option) => option.id === id)?.nome ?? null) : null
    }
    const pending = create.isPending || update.isPending

    const save = async (values: EventCreateData) => {
        try {
            if (event) await update.mutateAsync({ id: event.id, versao: event.versao, ...values })
            else await create.mutateAsync(values)
            toast.success(event ? "Evento atualizado" : "Evento criado")
            onClose()
        } catch (error) {
            setReview(null)
            if (!applyServerFieldErrors(form.setError, error)) toast.error(apiErrorMessage(error, "Não foi possível salvar o evento."))
        }
    }
    const submit = form.handleSubmit((values) => (event ? setReview(values) : save(values)))

    const changes = review && event ? describeChanges(event, review, ruleSummary(review.acontecimento, nameOf(review.acontecimento, review.referencia))) : []

    return (
        <Modal
            open
            onOpenChange={(open) => !open && !pending && onClose()}
            icon={Target}
            title={review ? "Confirmar alterações" : event ? `Editar ${event.nome}` : "Novo evento"}
            description={review ? "Valem para os fatos a partir de agora. O histórico continua com a versão anterior." : "Escolha o fato do CRM que representa este marco comercial."}
            footer={
                review ? (
                    <>
                        <Button type="button" disabled={pending} onClick={() => setReview(null)}>
                            Voltar
                        </Button>
                        <Button type="button" appearance="primary" isLoading={pending} onClick={() => void save(review)}>
                            Confirmar alterações
                        </Button>
                    </>
                ) : (
                    <>
                        <Button type="button" disabled={pending} onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" form="conversion-event-form" appearance="primary" disabled={Boolean(event) && !isDirty} isLoading={pending}>
                            {event ? "Revisar alterações" : "Criar evento"}
                        </Button>
                    </>
                )
            }
        >
            {review ? (
                <dl className="space-y-3 text-sm" aria-label="Resumo das alterações">
                    {changes.map((change) => (
                        <div key={change.label} className="rounded-lg border p-3">
                            <dt className="text-xs text-muted-foreground">{change.label}</dt>
                            <dd className="wrap-anywhere">
                                <span className="text-muted-foreground line-through">{change.from || "vazio"}</span> → <span className="font-medium">{change.to || "vazio"}</span>
                            </dd>
                        </div>
                    ))}
                </dl>
            ) : (
                <form id="conversion-event-form" className="space-y-4" noValidate onSubmit={(submitEvent) => void submit(submitEvent)}>
                    <TextField label="Nome do evento" isRequired maxLength={EVENT_NAME_MAX} error={errors.nome?.message} {...form.register("nome")} />
                    <TextArea label="Descrição" rows={2} maxLength={EVENT_DESCRIPTION_MAX} helperText="Opcional." error={errors.descricao?.message} {...form.register("descricao")} />
                    <Controller
                        control={form.control}
                        name="acontecimento"
                        render={({ field }) => (
                            <Select
                                label="Acontecimento"
                                isRequired
                                options={FACT_OPTIONS}
                                value={field.value}
                                onValueChange={(value) => {
                                    field.onChange(value)
                                    form.setValue("referencia", value === event?.acontecimento ? event.referencia : null, { shouldDirty: true })
                                    form.clearErrors("referencia")
                                }}
                                error={errors.acontecimento?.message}
                            />
                        )}
                    />
                    <AnimatePresence initial={false}>
                        {kind && (
                            <motion.div key={kind} {...reveal}>
                                <Controller
                                    control={form.control}
                                    name="referencia"
                                    render={({ field }) => (
                                        <Select
                                            label={kind === "coluna" ? "Coluna do funil" : "Tipo de compromisso"}
                                            isRequired
                                            options={choices}
                                            value={field.value ?? ""}
                                            onValueChange={field.onChange}
                                            isLoading={options.isLoading}
                                            helperText={kind === "coluna" ? "Renomear a coluna não desfaz o vínculo." : "Só contam compromissos vinculados a uma oportunidade."}
                                            error={errors.referencia?.message}
                                        />
                                    )}
                                />
                            </motion.div>
                        )}
                    </AnimatePresence>
                    {options.isError && (
                        <Alert
                            appearance="danger"
                            actions={
                                <Button type="button" appearance="link" onClick={() => void options.refetch()}>
                                    Tentar novamente
                                </Button>
                            }
                        >
                            Não foi possível carregar as colunas e os tipos de compromisso.
                        </Alert>
                    )}
                    <Controller
                        control={form.control}
                        name="ativo"
                        render={({ field }) => <ToggleCard id="evento-ativo" label="Evento ativo" description="Desativado, o evento fica guardado e não registra novos fatos." checked={field.value ?? true} onCheckedChange={field.onChange} />}
                    />
                    <Alert appearance="information">{ruleSummary(acontecimento, nameOf(acontecimento, referencia))}</Alert>
                </form>
            )}
        </Modal>
    )
}

function describeChanges(event: ConversionEventDto, next: EventCreateData, summary: string): Array<{ label: string; from: string; to: string }> {
    const state = (ativo: boolean) => (ativo ? "Ativo" : "Desativado")
    return [
        { label: "Nome", from: event.nome, to: next.nome },
        { label: "Descrição", from: event.descricao, to: next.descricao },
        { label: "Regra", from: event.resumo, to: summary },
        { label: "Situação", from: state(event.ativo), to: state(next.ativo) },
    ].filter((change) => change.from !== change.to)
}
