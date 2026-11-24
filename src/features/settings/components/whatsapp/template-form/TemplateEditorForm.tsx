"use client"

import { useEffect, useMemo, useState } from "react"
import axios from "axios"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Eye, Loader2, Lock, Send } from "lucide-react"
import { FormProvider, useForm, useWatch, type FieldPath } from "react-hook-form"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { OptionTabs } from "@/components/crm/option-tabs"
import { apiErrorMessage } from "@/lib/api"
import { useSaveWhatsAppTemplate } from "../../../hooks/useWhatsAppTemplates"
import { EMPTY_TEMPLATE_FORM, templateFormSchema, type TemplateFormData, type TemplateFormInput } from "../../../schemas/whatsapp-template.schema"
import type { TemplateRejectionDetails, WhatsAppTemplateDto } from "../../../types"
import { AuthenticationSection } from "./AuthenticationSection"
import { authenticationPreview, templateToForm } from "./template-form-mapping"
import { BodySection } from "./BodySection"
import { ButtonsSection } from "./ButtonsSection"
import { FooterSection } from "./FooterSection"
import { HeaderSection } from "./HeaderSection"
import { IdentitySection } from "./IdentitySection"
import { WhatsAppPreview } from "./preview/WhatsAppPreview"
import { TemplateNumberProvider } from "./template-number-context"

type PreviewMode = "examples" | "variables"
const PREVIEW_OPTIONS = [
    { value: "examples" as const, label: "Com exemplos" },
    { value: "variables" as const, label: "Variáveis" },
]

/** Erros por campo de uma recusa (422) da Meta, ou `null`. */
export function rejectionDetails(error: unknown): TemplateRejectionDetails | null {
    if (!axios.isAxiosError(error) || error.response?.status !== 422) return null
    const details = (error.response.data as { details?: TemplateRejectionDetails } | undefined)?.details
    return details?.fieldErrors?.length ? details : null
}

interface TemplateEditorFormProps {
    businessName: string
    /** Edição/visualização; ausente = novo template. */
    template?: WhatsAppTemplateDto
    readOnly: boolean
    readOnlyReason?: string | null
    onDone: () => void
    /** Número cujos templates são editados (ZC-37); `null` = o único ativo. */
    numberId: string | null
}

/** Formulário do template à esquerda e prévia do WhatsApp à direita (fixa ao rolar). */
export function TemplateEditorForm(props: TemplateEditorFormProps) {
    return (
        <TemplateNumberProvider value={props.numberId}>
            <TemplateEditorFormBody {...props} />
        </TemplateNumberProvider>
    )
}

function TemplateEditorFormBody({ businessName, template, readOnly, readOnlyReason, onDone, numberId }: TemplateEditorFormProps) {
    const form = useForm<TemplateFormInput, unknown, TemplateFormData>({
        resolver: zodResolver(templateFormSchema),
        defaultValues: template ? templateToForm(template) : EMPTY_TEMPLATE_FORM,
        mode: "onChange",
    })
    const values = useWatch({ control: form.control }) as TemplateFormInput
    const [preview, setPreview] = useState<PreviewMode>("examples")
    const save = useSaveWhatsAppTemplate(template?.templateId ?? null, numberId)
    const { isDirty, errors } = form.formState
    const editing = Boolean(template)
    const authentication = values.category === "AUTHENTICATION"
    // Autenticação: a prévia mostra o texto fixo da Meta (código, validade e botão de copiar).
    const previewValues = useMemo<TemplateFormInput>(() => {
        if (!authentication) return values
        const { body, footer } = authenticationPreview(values)
        return { ...values, headerType: "NONE", body, bodyExamples: [], footer, buttons: [{ type: "COPY_CODE", text: values.authButtonText?.trim() || "Copiar código" }] }
    }, [authentication, values])

    // Alterações não salvas: o navegador pede confirmação antes de sair da página.
    useEffect(() => {
        if (!isDirty || save.isSuccess) return
        const warn = (event: BeforeUnloadEvent) => event.preventDefault()
        window.addEventListener("beforeunload", warn)
        return () => window.removeEventListener("beforeunload", warn)
    }, [isDirty, save.isSuccess])

    const onSubmit = form.handleSubmit(
        async (data) => {
            try {
                await save.mutateAsync(data)
                toast.success(editing ? "Alterações enviadas para a análise da Meta." : "Template enviado para a aprovação da Meta.")
                onDone()
            } catch (error) {
                const details = rejectionDetails(error)
                if (!details) return void toast.error(apiErrorMessage(error, "Não foi possível salvar o template."))
                for (const item of details.fieldErrors) {
                    if (item.field === "root") form.setError("root.server", { message: item.reason })
                    else form.setError(item.field as FieldPath<TemplateFormInput>, { message: item.reason }, { shouldFocus: true })
                }
                toast.error("A Meta recusou o template. Veja os campos destacados.")
            }
        },
        () => toast.error("Revise os campos destacados."),
    )

    return (
        <FormProvider {...form}>
            <form noValidate onSubmit={(event) => void onSubmit(event)} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
                <div className="space-y-3">
                    {readOnly && (
                        <p className="flex items-start gap-1.5 rounded-md border bg-muted/50 px-3 py-2 text-xs text-muted-foreground" role="status">
                            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {readOnlyReason ?? "Somente leitura."}
                        </p>
                    )}
                    <IdentitySection editing={editing} disabled={readOnly} />
                    <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                            key={authentication ? "authentication" : "content"}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            transition={{ duration: 0.18 }}
                            className="space-y-3"
                        >
                            {authentication ? (
                                <AuthenticationSection disabled={readOnly} />
                            ) : (
                                <>
                                    <HeaderSection editing={editing} disabled={readOnly} />
                                    <BodySection disabled={readOnly} />
                                    <FooterSection disabled={readOnly} />
                                    <ButtonsSection disabled={readOnly} />
                                </>
                            )}
                        </motion.div>
                    </AnimatePresence>
                    <AnimatePresence initial={false}>
                        {errors.root?.server?.message && (
                            <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-xs text-destructive">
                                {errors.root.server.message}
                            </motion.p>
                        )}
                    </AnimatePresence>
                    <div className="sticky bottom-0 z-10 -mx-1 flex justify-end gap-2 border-t bg-background/95 px-1 py-3 backdrop-blur">
                        <Button type="button" variant="outline" onClick={onDone} disabled={save.isPending}>
                            {readOnly ? "Voltar" : "Cancelar"}
                        </Button>
                        {!readOnly && (
                            <Button type="submit" disabled={save.isPending || (editing && !isDirty)}>
                                {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                                {editing ? "Salvar e reenviar à Meta" : "Enviar para aprovação"}
                            </Button>
                        )}
                    </div>
                </div>
                <aside className="space-y-2 lg:sticky lg:top-4">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                            <Eye className="h-4 w-4 text-primary" aria-hidden /> Prévia
                        </h2>
                        <OptionTabs options={PREVIEW_OPTIONS} value={preview} onChange={setPreview} aria-label="Mostrar variáveis" className="w-56" />
                    </div>
                    <WhatsAppPreview values={previewValues} businessName={businessName} showExamples={preview === "examples"} />
                    <p className="text-[11px] text-muted-foreground">A aparência pode variar um pouco entre aparelhos e versões do WhatsApp.</p>
                </aside>
            </form>
        </FormProvider>
    )
}
