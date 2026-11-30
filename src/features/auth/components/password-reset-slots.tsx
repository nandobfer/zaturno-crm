"use client"

import Link from "next/link"
import { useState } from "react"
import { ArrowRight } from "lucide-react"
import type { PasswordResetFieldProps, PasswordResetSlots } from "@nandobfer/integracoes/auth/react"
import { Button } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { cn } from "@/lib/utils"
import { AuthCard } from "./AuthCard"
import { AuthFormError } from "./AuthFormError"
import { AuthHeading } from "./AuthHeading"
import { PasswordToggle } from "./PasswordToggle"
import { AUTH_FIELD, AUTH_SUBMIT, AUTH_SUBMIT_STYLE } from "./auth-styles"

/**
 * Peças do DS Zaturno nas telas do "Esqueci minha senha" do módulo Autenticação (ZC-78): a mesma moldura, título,
 * campos, botão neon e mensagens da tela de entrada. O fluxo, a validação e os textos vêm da biblioteca.
 */

function EmailField({ id, label, autoComplete, placeholder, error, disabled, registration }: PasswordResetFieldProps) {
    return <TextField id={id} label={label} isLabelHidden iconBefore="user" size="lg" type="email" autoComplete={autoComplete} placeholder={placeholder} disabled={disabled} error={error} className={AUTH_FIELD} {...registration} />
}

function PasswordField({ id, label, autoComplete, placeholder, error, disabled, registration }: PasswordResetFieldProps) {
    const [visible, setVisible] = useState(false)
    return (
        <TextField
            id={id}
            label={label}
            isLabelHidden
            iconBefore="lock"
            size="lg"
            type={visible ? "text" : "password"}
            autoComplete={autoComplete}
            placeholder={placeholder}
            disabled={disabled}
            error={error}
            className={AUTH_FIELD}
            elemAfterInput={<PasswordToggle visible={visible} onToggle={() => setVisible((value) => !value)} controls={id} />}
            {...registration}
        />
    )
}

export const PASSWORD_RESET_SLOTS: Partial<PasswordResetSlots> = {
    Frame: ({ children, testId }) => <AuthCard testId={testId}>{children}</AuthCard>,
    Heading: ({ title, description }) => <AuthHeading title={title} subtitle={description} />,
    EmailField,
    PasswordField,
    SubmitButton: ({ children, loading }) => (
        <Button type="submit" appearance="primary" fullWidth isLoading={loading} disabled={loading} iconAfter={ArrowRight} className={cn("mt-2", AUTH_SUBMIT)} style={AUTH_SUBMIT_STYLE}>
            {children}
        </Button>
    ),
    ErrorMessage: AuthFormError,
    Message: ({ tone, children }) => (
        <p role="status" className={cn("text-body-large", tone === "error" ? "text-danger" : tone === "success" ? "text-default" : "text-subtle")}>
            {children}
        </p>
    ),
    BackLink: ({ href, children }) => (
        <Link href={href} className="text-sm font-medium text-brand hover:underline focus-visible:underline focus-visible:outline-none">
            {children}
        </Link>
    ),
}
