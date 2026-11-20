"use client"

import type { UseFormReturn } from "react-hook-form"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Alert } from "@/components/zaturno/alert"
import { Avatar } from "@/components/zaturno/avatar"
import { Checkbox } from "@/components/zaturno/checkbox"
import { TextField } from "@/components/zaturno/text-field"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { PhoneInput } from "@/components/crm/phone-input"
import type { UserInput } from "../schemas"
import type { AdminUserDto } from "../services/user-admin-service"

interface UserGeneralTabProps {
    form: UseFormReturn<UserInput>
    /** Usuário em edição (null ao cadastrar): cabeçalho com a foto. */
    user: AdminUserDto | null
    isEditMode: boolean
    isSelf: boolean
}

/** Aba "Geral" do formulário de usuário (layout do Smart Desk, campos do CRM). */
export function UserGeneralTab({ form, user, isEditMode, isSelf }: UserGeneralTabProps) {
    const { register, setValue, watch, formState } = form
    const ativo = watch("ativo")
    const errors = formState.errors

    return (
        <div className="space-y-4">
            {user && (
                <div className="flex items-center gap-3 border-b border-default pb-4">
                    <Avatar name={user.nome} src={user.fotoUrl || undefined} size="xl" isDecorative />
                    <div className="min-w-0">
                        <p className="truncate font-semibold text-default">{user.nome}</p>
                        <p className="truncate text-sm text-subtle">{user.email}</p>
                        <p className="text-xs text-subtlest">
                            {user.ultimoAcesso
                                ? `Último acesso ${formatDistanceToNow(new Date(user.ultimoAcesso), { addSuffix: true, locale: ptBR })}`
                                : "Ainda não acessou"}
                        </p>
                    </div>
                </div>
            )}
            <Checkbox
                id="user-ativo"
                label="Usuário ativo"
                helperText={isSelf ? "Você não pode desativar o próprio usuário" : "Ative ou desative o acesso"}
                className="rounded-xl border border-default bg-neutral p-3"
                checked={ativo}
                disabled={isSelf}
                onCheckedChange={(checked) => setValue("ativo", checked === true, { shouldDirty: true })}
            />

            <div className={FORM_GRID}>
                <TextField id="user-nome" label="Nome" required placeholder="Nome completo do usuário" error={errors.nome?.message} {...register("nome")} />
                <TextField
                    id="user-email"
                    label="E-mail"
                    required
                    type="email"
                    disabled={isEditMode}
                    placeholder="email@exemplo.com"
                    error={errors.email?.message}
                    {...register("email")}
                />
                <Field
                    id="user-telefone"
                    label="Celular (WhatsApp)"
                    required
                    error={errors.telefone?.message}
                    hint="Usado no WhatsApp"
                >
                    <PhoneInput id="user-telefone" placeholder="(44) 99999-0000" aria-required="true" {...register("telefone")} />
                </Field>
            </div>

            {!isEditMode && (
                <Alert appearance="information" title="Acesso">
                    O usuário é cadastrado com os perfis e empresas escolhidos. O login no CRM (senha e e-mail de boas-vindas) está em
                    desenvolvimento.
                </Alert>
            )}
        </div>
    )
}
