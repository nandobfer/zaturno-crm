"use client"

import { useState } from "react"
import { Globe } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { useCreateSite, useUpdateSite } from "../../hooks/useMarketingSites"
import { SITE_LIMITS } from "../../sites/constants"
import { siteCreateSchema, type SiteCreateData, type SiteCreateInput } from "../../sites/schemas"
import type { MarketingSiteDto } from "../../sites/types"

/** Cadastro do site: nome e endereços autorizados. */
export function SiteDialog({ site, onClose }: { site: MarketingSiteDto | null; onClose: () => void }) {
    const create = useCreateSite()
    const update = useUpdateSite()
    const form = useForm<SiteCreateInput, unknown, SiteCreateData>({ resolver: zodResolver(siteCreateSchema), mode: "onChange", defaultValues: { nome: site?.nome ?? "", origens: site?.origens ?? [] } })
    // A versão é a dos valores que abriram o diálogo: com a da lista, que muda por baixo, salvar desfaria a edição de outra pessoa.
    const [versao] = useState(site?.versao)
    const { errors, isDirty } = form.formState
    const pending = create.isPending || update.isPending
    const originError = Array.isArray(errors.origens) ? errors.origens.find(Boolean)?.message : (errors.origens?.message ?? errors.origens?.root?.message)

    const submit = form.handleSubmit(async (values) => {
        try {
            if (site) await update.mutateAsync({ id: site.id, versao: versao!, ...values })
            else await create.mutateAsync(values)
            toast.success(site ? "Site atualizado" : "Site cadastrado")
            onClose()
        } catch (error) {
            if (!applyServerFieldErrors(form.setError, error)) toast.error(apiErrorMessage(error, "Não foi possível salvar o site."))
        }
    })

    return (
        <Modal
            open
            onOpenChange={(open) => !open && !pending && onClose()}
            icon={Globe}
            title={site ? `Editar ${site.nome}` : "Novo site"}
            description="O CRM só aceita chamadas do navegador vindas dos endereços autorizados."
            footer={
                <>
                    <Button type="button" disabled={pending} onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="submit" form="marketing-site-form" appearance="primary" disabled={Boolean(site) && !isDirty} isLoading={pending}>
                        {site ? "Salvar site" : "Cadastrar site"}
                    </Button>
                </>
            }
        >
            <form id="marketing-site-form" className="space-y-4" noValidate onSubmit={(event) => void submit(event)}>
                <TextField label="Nome do site" isRequired maxLength={SITE_LIMITS.nome} error={errors.nome?.message} {...form.register("nome")} />
                <Controller
                    control={form.control}
                    name="origens"
                    render={({ field }) => (
                        <TextArea
                            label="Endereços autorizados"
                            isRequired
                            rows={3}
                            defaultValue={field.value.join("\n")}
                            placeholder="https://www.empresa.com.br"
                            helperText="Um por linha, com https:// e sem caminho. O primeiro é o principal. Com e sem www são endereços diferentes."
                            onChange={(event) => field.onChange(event.target.value.split("\n").map((line) => line.trim()).filter(Boolean))}
                            onBlur={field.onBlur}
                            error={originError}
                        />
                    )}
                />
                {!site && <Alert appearance="information">O site começa pausado. Cadastre um formulário, instale o script e ative o recebimento.</Alert>}
            </form>
        </Modal>
    )
}
