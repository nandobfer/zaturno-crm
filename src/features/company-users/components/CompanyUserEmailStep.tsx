"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { companyUserLookupSchema, type CompanyUserLookupInput } from "../schemas"

interface CompanyUserEmailStepProps {
    initialEmail: string
    checking: boolean
    onCancel: () => void
    onSubmit: (email: string) => void
}

/** 1º passo do convite: o e-mail da pessoa (o servidor verifica se já existe uma conta). */
export function CompanyUserEmailStep({ initialEmail, checking, onCancel, onSubmit }: CompanyUserEmailStepProps) {
    const form = useForm<CompanyUserLookupInput>({ resolver: zodResolver(companyUserLookupSchema), defaultValues: { email: initialEmail }, mode: "onChange" })
    return (
        <form onSubmit={form.handleSubmit(({ email }) => onSubmit(email))} className="flex flex-col gap-6" noValidate>
            <TextField
                id="company-user-lookup-email"
                label="E-mail"
                required
                type="email"
                autoFocus
                placeholder="email@exemplo.com"
                helperText="Se a pessoa já tiver conta, ela só ganha acesso a esta empresa. Senão, você faz o cadastro."
                error={form.formState.errors.email?.message}
                {...form.register("email")}
            />
            <div className="flex justify-end gap-2">
                <Button onClick={onCancel} disabled={checking}>
                    Cancelar
                </Button>
                <Button type="submit" appearance="primary" isLoading={checking}>
                    Continuar
                </Button>
            </div>
        </form>
    )
}
