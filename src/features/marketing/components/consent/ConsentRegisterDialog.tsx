"use client"

import { useState } from "react"
import { format } from "date-fns"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { DatePicker } from "@/components/crm/date-picker"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { OptionTabs } from "@/components/crm/option-tabs"
import { TimePicker } from "@/components/crm/time-picker"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { CONSENT_PURPOSE_HINTS, CONSENT_PURPOSE_LABELS, CONSENT_PURPOSES, CONSENT_SOURCE_LABELS, MANUAL_CONSENT_SOURCES, type ConsentPurpose, type ManualConsentSource } from "../../constants"
import { consentRegisterSchema, EVIDENCE_REF_MAX, type ConsentRegisterInput } from "../../schemas"
import { useRegisterConsent } from "../../hooks/useMarketing"
import type { ContactConsentsDto } from "../../types"

interface ConsentRegisterDialogProps {
    contact: { id: string; nome: string }
    data: ContactConsentsDto
    onClose: () => void
}

/**
 * Registro assistido (D2): a pessoa registra uma manifestação que o contato já fez. A versão do texto é a vigente da
 * finalidade; nada vem marcado como autorizado.
 */
export function ConsentRegisterDialog({ contact, data, onClose }: ConsentRegisterDialogProps) {
    const register = useRegisterConsent(contact.id)
    const [now] = useState(() => new Date())
    const [date, setDate] = useState(() => format(now, "yyyy-MM-dd"))
    const [time, setTime] = useState(() => format(now, "HH:mm"))
    const versionOf = (finalidade: ConsentPurpose) => data.textos.find((text) => text.finalidade === finalidade)?.versao ?? 0
    const form = useForm<ConsentRegisterInput>({
        resolver: zodResolver(consentRegisterSchema),
        mode: "onChange",
        defaultValues: { finalidade: "atribuicao", manifestadaEm: now.toISOString(), textoVersao: versionOf("atribuicao"), evidenciaRef: "" },
    })
    const { errors } = form.formState
    const [finalidade, manifestacao, fonte] = useWatch({ control: form.control, name: ["finalidade", "manifestacao", "fonte"] })
    const text = data.textos.find((item) => item.finalidade === finalidade)
    const authorizing = manifestacao === "autorizada"
    const blocked = !authorizing ? null : (data.indisponivel ?? (text ? null : "Esta finalidade não está habilitada em Configurações › Marketing."))

    const setMoment = (nextDate: string, nextTime: string) => {
        setDate(nextDate)
        setTime(nextTime)
        const moment = new Date(`${nextDate}T${nextTime}:00`)
        form.setValue("manifestadaEm", Number.isNaN(moment.getTime()) ? "" : moment.toISOString(), { shouldValidate: true })
    }

    const submit = form.handleSubmit(async (values) => {
        try {
            await register.mutateAsync(values)
            toast.success(values.manifestacao === "autorizada" ? "Autorização registrada" : "Recusa registrada")
            onClose()
        } catch (error) {
            if (!applyServerFieldErrors(form.setError, error)) toast.error(apiErrorMessage(error, "Não foi possível registrar a manifestação."))
        }
    })

    return (
        <Modal
            open
            onOpenChange={(open) => !open && !register.isPending && onClose()}
            title={`Manifestação de ${contact.nome}`}
            description="Registre só o que o contato já declarou. Clicar num anúncio ou mandar mensagem não é autorização."
            footer={
                <>
                    <Button type="button" disabled={register.isPending} onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="button" appearance="primary" disabled={!form.formState.isValid || blocked !== null} isLoading={register.isPending} onClick={() => void submit()}>
                        Registrar
                    </Button>
                </>
            }
        >
            <form
                className="space-y-4"
                noValidate
                onSubmit={(event) => {
                    event.preventDefault()
                    if (!blocked) void submit()
                }}
            >
                <Select
                    label="Finalidade"
                    isRequired
                    value={finalidade}
                    options={CONSENT_PURPOSES.map((value) => ({ value, label: CONSENT_PURPOSE_LABELS[value] }))}
                    onValueChange={(value) => {
                        form.setValue("finalidade", value as ConsentPurpose, { shouldValidate: true })
                        form.setValue("textoVersao", versionOf(value as ConsentPurpose), { shouldValidate: true })
                    }}
                    helperText={CONSENT_PURPOSE_HINTS[finalidade]}
                    error={errors.finalidade?.message}
                />
                <div className="rounded-lg border p-3 text-sm">
                    <p className="text-xs text-muted-foreground">{text ? `Texto apresentado ao contato (versão ${text.versao})` : "Texto apresentado ao contato"}</p>
                    <p className="whitespace-pre-line wrap-anywhere">{text?.texto ?? "Nenhum texto vigente para esta finalidade. Só a recusa pode ser registrada."}</p>
                </div>
                <Field id="consent-manifestacao" label="O contato" required error={errors.manifestacao?.message ?? blocked ?? errors.textoVersao?.message}>
                    <OptionTabs
                        aria-label="Manifestação do contato"
                        value={(manifestacao ?? "") as "autorizada" | "recusada"}
                        onChange={(value) => form.setValue("manifestacao", value, { shouldValidate: true })}
                        options={[
                            { value: "autorizada", label: "Autorizou" },
                            { value: "recusada", label: "Recusou" },
                        ]}
                    />
                </Field>
                <div className={FORM_GRID}>
                    <Field id="consent-data" label="Data da manifestação" required error={errors.manifestadaEm?.message}>
                        <DatePicker id="consent-data" value={date} toDate={now} disabled={{ after: now }} onChange={(value) => setMoment(value, time)} />
                    </Field>
                    <Field id="consent-hora" label="Horário" required>
                        <TimePicker id="consent-hora" value={time} onChange={(value) => setMoment(date, value)} />
                    </Field>
                </div>
                <Select
                    label="Como o contato se manifestou"
                    isRequired
                    placeholder="Escolha"
                    value={fonte}
                    options={MANUAL_CONSENT_SOURCES.map((value) => ({ value, label: CONSENT_SOURCE_LABELS[value] }))}
                    onValueChange={(value) => form.setValue("fonte", value as ManualConsentSource, { shouldValidate: true })}
                    error={errors.fonte?.message}
                />
                <TextField label="Onde está a prova" isRequired maxLength={EVIDENCE_REF_MAX} helperText="Ex.: mensagem de 12/03 na conversa, gravação da ligação, formulário arquivado." error={errors.evidenciaRef?.message} {...form.register("evidenciaRef")} />
            </form>
        </Modal>
    )
}
