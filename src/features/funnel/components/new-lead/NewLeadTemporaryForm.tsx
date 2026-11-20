"use client"

import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PhoneInput } from "@/components/crm/phone-input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { CompanyBranchOption } from "@/features/companies/hooks/useCompanyDirectory"
import { formatPhone, normalizePhone } from "@/features/clients/utils/phone"
import type { CreatableStage } from "../../constants"
import { temporaryLeadSchema, type TemporaryLeadInput } from "../../schemas"
import { Field } from "@/components/crm/field"

interface NewLeadTemporaryFormProps {
    etapa: CreatableStage
    branches: CompanyBranchOption[]
    pending: boolean
    onSubmit: (data: { nome: string; celular: string; filialId: string | null }) => void
}

/**
 * Lead TEMPORÁRIO: nome + WhatsApp (mesmo schema da API). Vira um contato não identificado; se a
 * pessoa mandar mensagem, cai neste mesmo lead. Depois, o usuário vincula ou cadastra o cliente.
 */
export function NewLeadTemporaryForm({ etapa, branches, pending, onSubmit }: NewLeadTemporaryFormProps) {
    const form = useForm<TemporaryLeadInput>({
        resolver: zodResolver(temporaryLeadSchema),
        mode: "onChange",
        defaultValues: { tipo: "temporario", etapa, nome: "", celular: "", filialId: branches[0]?.id ?? null },
    })
    const { errors } = form.formState
    const celular = form.watch("celular")
    const normalized = celular ? normalizePhone(celular) : null

    useEffect(() => form.setValue("etapa", etapa), [etapa, form])
    useEffect(() => {
        if (!form.getValues("filialId") && branches[0]) form.setValue("filialId", branches[0].id)
    }, [branches, form])

    const submit = form.handleSubmit((data) => {
        const parsed = temporaryLeadSchema.parse(data)
        onSubmit({ nome: parsed.nome, celular: parsed.celular, filialId: parsed.filialId ?? null })
    })

    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <Field id="lead-temp-nome" label="Nome" error={errors.nome?.message}>
                <Input id="lead-temp-nome" autoFocus placeholder="Nome da pessoa ou da empresa" {...form.register("nome")} aria-invalid={Boolean(errors.nome)} />
            </Field>
            <div className="space-y-1.5">
                <Label htmlFor="lead-temp-celular">WhatsApp</Label>
                <PhoneInput id="lead-temp-celular" placeholder="(41) 99999-9999" {...form.register("celular")} aria-invalid={Boolean(errors.celular)} />
                {errors.celular ? (
                    <p className="text-xs text-destructive">{errors.celular.message}</p>
                ) : (
                    normalized?.e164 && (
                        <p className="text-xs text-muted-foreground">
                            Será salvo como {formatPhone(normalized.e164)}
                            {!normalized.whatsappValido && " — parece não ser um celular com WhatsApp"}
                        </p>
                    )
                )}
            </div>
            {branches.length > 0 && (
                <div className="space-y-1.5">
                    <Label htmlFor="lead-temp-filial">Filial</Label>
                    <Select value={form.watch("filialId") ?? undefined} onValueChange={(value) => form.setValue("filialId", value, { shouldValidate: true })}>
                        <SelectTrigger id="lead-temp-filial">
                            <SelectValue placeholder="Selecione a filial" />
                        </SelectTrigger>
                        <SelectContent>
                            {branches.map((branch) => (
                                <SelectItem key={branch.id} value={branch.id}>
                                    {branch.codigo} · {branch.nome}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            )}
            <p className="text-xs text-muted-foreground">O lead fica sem cliente até você vincular ou cadastrar o cliente. Sem cliente, não é possível cotar.</p>
            <div className="flex justify-end">
                <Button type="submit" disabled={pending}>
                    {pending ? <Loader2 className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />} Criar lead temporário
                </Button>
            </div>
        </form>
    )
}
