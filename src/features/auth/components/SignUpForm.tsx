"use client"

import Link from "next/link"
import { useState, type ReactNode } from "react"
import { useForm, type FieldErrors } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { motion } from "framer-motion"
import { signIn } from "next-auth/react"
import { Button } from "@/components/zaturno/button"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { authPageHref, safeCallbackUrl } from "@/lib/auth/callback-url"
import { CompanyDataFields } from "@/features/companies/components/CompanyDataFields"
import { useCompanySlugSuggestion } from "@/features/companies/hooks/useCompanySlugSuggestion"
import { signUpWithCompanySchema, type SignUpWithCompanyInput } from "../schemas"
import { useRegisterAccount } from "../hooks/useRegisterAccount"
import { credentialsResultMessage } from "../sign-in-errors"
import { navigateTo } from "../navigate"
import { AuthCard } from "./AuthCard"
import { AuthFormError } from "./AuthFormError"
import { AUTH_SUBTITLE, AuthHeading } from "./AuthHeading"
import { AUTH_FIELD, AUTH_SUBMIT, AUTH_SUBMIT_STYLE } from "./auth-styles"
import { SignUpUserFields } from "./SignUpUserFields"

type SignUpTab = "empresa" | "usuario"

const USER_FIELDS = ["nome", "email", "senha", "confirmarSenha", "aceiteTermos", "versaoTermos"] as const
const hasUserError = (errors: FieldErrors<SignUpWithCompanyInput>) => USER_FIELDS.some((field) => Boolean(errors[field]))

/**
 * Autocadastro (ZC-11): abas Empresa (nome e identificador na URL, sugerido pelo nome) e Usuário (Nome, E-mail, Senha,
 * Confirmar senha e o aceite dos termos, ZC-9). Os dois painéis ficam montados — trocar de aba não perde nada — e um
 * único botão valida os dois, levando à aba com erro. Cria a empresa e a conta juntas e já entra; se a entrada falhar,
 * leva à tela de entrada. Depois de entrar, segue para o `callbackUrl` seguro (ex.: `/assinar`, ZC-23) ou para `/inicio`.
 */
export function SignUpForm({ versaoTermos, callbackUrl = null }: { versaoTermos: number; callbackUrl?: string | null }) {
    const destino = safeCallbackUrl(callbackUrl)
    const form = useForm<SignUpWithCompanyInput>({
        resolver: zodResolver(signUpWithCompanySchema),
        defaultValues: { empresa: { nome: "", slug: "" }, nome: "", email: "", senha: "", confirmarSenha: "", aceiteTermos: false, versaoTermos },
        mode: "onChange",
    })
    const register = useRegisterAccount()
    const nomeEmpresa = useCompanySlugSuggestion(form, "empresa.nome", "empresa.slug")
    const [tab, setTab] = useState<SignUpTab>("empresa")
    const [error, setError] = useState<string | null>(null)
    const [entering, setEntering] = useState(false)
    const { errors } = form.formState

    const submit = form.handleSubmit(
        async (values) => {
            setError(null)
            try {
                await register.mutateAsync(values)
            } catch (err) {
                const message = apiErrorMessage(err, "Não foi possível criar sua conta.")
                const code = apiErrorCode(err)
                if (code === "EMAIL_TAKEN") {
                    form.setError("email", { message }, { shouldFocus: false })
                    setTab("usuario")
                } else if (code === "SLUG_TAKEN") {
                    form.setError("empresa.slug", { message }, { shouldFocus: false })
                    setTab("empresa")
                } else {
                    setError(message)
                }
                return
            }
            setEntering(true)
            const result = await signIn("credentials", { email: values.email, senha: values.senha, redirect: false, redirectTo: destino }).catch(() => null)
            navigateTo(credentialsResultMessage(result) ? authPageHref("/sign-in", callbackUrl) : destino)
        },
        (invalid) => setTab(invalid.empresa ? "empresa" : "usuario"),
    )

    const busy = register.isPending || entering
    return (
        <AuthCard testId="sign-up-form">
            <AuthHeading title="Crie sua conta" subtitle={AUTH_SUBTITLE} />
            <form onSubmit={submit} className="flex flex-col gap-4" noValidate aria-label="Criar conta">
                <Tabs
                    label="Etapas do cadastro"
                    fullWidth
                    value={tab}
                    onValueChange={(value) => setTab(value as SignUpTab)}
                    items={[
                        { value: "empresa", label: "Empresa", hasError: Boolean(errors.empresa) },
                        { value: "usuario", label: "Usuário", hasError: hasUserError(errors) },
                    ]}
                    className="gap-4"
                >
                    <SignUpPanel tab="empresa" active={tab}>
                        <CompanyDataFields
                            nome={nomeEmpresa}
                            slug={form.register("empresa.slug")}
                            errors={{ nome: errors.empresa?.nome?.message, slug: errors.empresa?.slug?.message }}
                            idPrefix="sign-up-empresa"
                            nomeLabel="Nome da empresa"
                            size="lg"
                            fieldClassName={AUTH_FIELD}
                            slugNotice={<p className="text-body-small text-subtle">Endereço do seu CRM: letras minúsculas, números e hífen.</p>}
                        />
                    </SignUpPanel>
                    <SignUpPanel tab="usuario" active={tab}>
                        <SignUpUserFields form={form} />
                    </SignUpPanel>
                </Tabs>
                <AuthFormError message={error} />
                <Button type="submit" appearance="primary" fullWidth isLoading={busy} className={AUTH_SUBMIT} style={AUTH_SUBMIT_STYLE}>
                    Criar conta
                </Button>
                <p className="text-center text-sm text-subtle">
                    Já tem conta?{" "}
                    <Link href={authPageHref("/sign-in", callbackUrl)} className="font-medium text-brand hover:underline">
                        Entrar
                    </Link>
                </p>
            </form>
        </AuthCard>
    )
}

/** Painel sempre montado (forceMount): fora da aba ativa fica só escondido, sem perder o que foi digitado. */
function SignUpPanel({ tab, active, children }: { tab: SignUpTab; active: SignUpTab; children: ReactNode }) {
    return (
        <TabsPanel value={tab} forceMount asChild>
            <motion.div
                hidden={tab !== active}
                initial={false}
                animate={tab === active ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                className="flex flex-col gap-4"
            >
                {children}
            </motion.div>
        </TabsPanel>
    )
}
