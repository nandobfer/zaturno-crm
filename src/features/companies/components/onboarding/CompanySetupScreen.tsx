"use client"

import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { motion } from "framer-motion"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { APP_HOME_PATH } from "@/lib/auth/paths"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { AuthHeading } from "@/features/auth/components/AuthHeading"
import { AUTH_FIELD } from "@/features/auth/components/auth-styles"
import { navigateTo } from "@/features/auth/navigate"
import { signOut } from "@/features/auth/session-client"
import { ownCompanySchema, type OwnCompanyInput } from "../../schemas"
import { useCompanySlugSuggestion } from "../../hooks/useCompanySlugSuggestion"
import { useCompleteCompanySetup } from "../../hooks/useCompleteCompanySetup"
import { CompanyDataFields } from "../CompanyDataFields"

/**
 * "Crie sua empresa" (ZC-11): quem entrou pela primeira vez com o Google só pode criar a própria empresa ou sair. Usa a
 * moldura da entrada, como o aceite dos termos (`TermsAcceptanceScreen`). Criada, a conta fica vinculada a ela e entra
 * no CRM novo — ou segue para `nextPath` (ex.: `/assinar?…`, ZC-23, que continua a assinatura).
 */
export function CompanySetupScreen({ nextPath = APP_HOME_PATH }: { nextPath?: string } = {}) {
    const router = useRouter()
    const form = useForm<OwnCompanyInput>({ resolver: zodResolver(ownCompanySchema), defaultValues: { nome: "", slug: "" }, mode: "onChange" })
    const nome = useCompanySlugSuggestion(form, "nome", "slug")
    const create = useCompleteCompanySetup()
    const { errors } = form.formState

    const submit = form.handleSubmit(async (input) => {
        try {
            await create.mutateAsync(input)
        } catch (error) {
            const message = apiErrorMessage(error, "Não foi possível criar a empresa")
            const code = apiErrorCode(error)
            if (code === "SLUG_TAKEN") form.setError("slug", { message })
            else if (code === "COMPANY_SETUP_DONE") router.refresh()
            else toast.error(message)
            return
        }
        toast.success("Empresa criada")
        navigateTo(nextPath)
    })

    return (
        <AuthLayout>
            <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} aria-labelledby="company-setup-title" className="flex flex-col gap-300">
                <AuthHeading title={<span id="company-setup-title">Crie sua empresa</span>} subtitle="Último passo: dê um nome e um endereço para o seu CRM." />
                <form onSubmit={submit} className="flex flex-col gap-4" noValidate aria-label="Criar empresa">
                    <CompanyDataFields
                        nome={nome}
                        slug={form.register("slug")}
                        errors={{ nome: errors.nome?.message, slug: errors.slug?.message }}
                        idPrefix="company-setup"
                        nomeLabel="Nome da empresa"
                        size="lg"
                        fieldClassName={AUTH_FIELD}
                        slugNotice={<p className="text-body-small text-subtle">Endereço do seu CRM: letras minúsculas, números e hífen.</p>}
                    />
                    <div className="flex flex-wrap justify-end gap-100">
                        <Button type="button" appearance="subtle" iconBefore="log-out" disabled={create.isPending} onClick={() => void signOut()}>
                            Sair
                        </Button>
                        <Button type="submit" appearance="primary" isLoading={create.isPending}>
                            Criar empresa
                        </Button>
                    </div>
                </form>
            </motion.section>
        </AuthLayout>
    )
}
