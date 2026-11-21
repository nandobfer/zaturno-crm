"use client"

import { useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { TextField } from "@/components/zaturno/text-field"
import { MarkdownField } from "@/components/crm/markdown-field"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { legalPublishSchema, type LegalPublishInput } from "@/features/legal/schemas"
import { usePublishLegal } from "@/features/legal/hooks/useLegal"
import type { LegalVersionDto } from "@/features/legal/types"

/**
 * Rascunho da próxima versão, a partir da vigente. Publicar exige confirmação: todos os usuários, inclusive quem
 * publica, precisam aceitar a nova versão no próximo acesso. Textos iguais aos da vigente não são publicados.
 */
export function LegalTermsEditor({ vigente }: { vigente: LegalVersionDto | null }) {
    const publish = usePublishLegal()
    const [confirming, setConfirming] = useState(false)
    const base: LegalPublishInput = { termosDeUso: vigente?.termosDeUso ?? "", politicaPrivacidade: vigente?.politicaPrivacidade ?? "", notas: "" }
    const form = useForm<LegalPublishInput>({ resolver: zodResolver(legalPublishSchema), defaultValues: base, mode: "onChange" })
    const { errors, isDirty } = form.formState
    const [unchanged, setUnchanged] = useState(false)
    const leave = useUnsavedChangesGuard({ dirty: isDirty, onDiscard: () => form.reset(base) })

    const requestPublish = form.handleSubmit((values) => {
        const same = vigente && values.termosDeUso.trim() === vigente.termosDeUso && values.politicaPrivacidade.trim() === vigente.politicaPrivacidade
        setUnchanged(Boolean(same))
        if (!same) setConfirming(true)
    })

    return (
        // Sem <form>: o card fica dentro do formulário da integração (form aninhado é HTML inválido).
        <div role="group" className="flex flex-col gap-300" aria-label="Nova versão dos termos">
            <Controller
                control={form.control}
                name="termosDeUso"
                render={({ field }) => <MarkdownField id="legal-termos" label="Termos de uso" value={field.value} onChange={field.onChange} error={errors.termosDeUso?.message} disabled={publish.isPending} />}
            />
            <Controller
                control={form.control}
                name="politicaPrivacidade"
                render={({ field }) => (
                    <MarkdownField id="legal-privacidade" label="Política de privacidade" value={field.value} onChange={field.onChange} error={errors.politicaPrivacidade?.message} disabled={publish.isPending} />
                )}
            />
            <TextField id="legal-notas" label="Resumo das mudanças (opcional)" maxLength={500} disabled={publish.isPending} error={errors.notas?.message} {...form.register("notas")} />
            {unchanged && (
                <p role="alert" className="text-body text-danger">
                    Os textos são iguais aos da versão vigente.
                </p>
            )}
            <div className="flex flex-wrap justify-end gap-100 border-t border-default pt-300">
                <Button type="button" iconBefore="undo-2" disabled={!isDirty || publish.isPending} onClick={() => { form.reset(base); setUnchanged(false) }}>
                    Desfazer
                </Button>
                <Button type="button" appearance="primary" iconBefore="send" disabled={!isDirty} isLoading={publish.isPending} onClick={() => void requestPublish()}>
                    Publicar nova versão
                </Button>
            </div>
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Publicar nova versão?"
                description={`Todos os usuários, inclusive você, precisarão aceitar a versão ${(vigente?.versao ?? 0) + 1} no próximo acesso. Versões publicadas não podem ser editadas.`}
                confirmLabel="Publicar"
                appearance="primary"
                onConfirm={async () => {
                    await publish.mutateAsync(form.getValues())
                }}
                errorMessage="Não foi possível publicar. Tente novamente."
            />
            <UnsavedChangesDialog {...leave.dialog} />
        </div>
    )
}
