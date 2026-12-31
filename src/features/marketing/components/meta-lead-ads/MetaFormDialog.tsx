"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { ClipboardList } from "lucide-react"
import { FormProvider, useForm } from "react-hook-form"
import { toast } from "sonner"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { useConfigureForm, useMetaForm } from "../../hooks/useMetaLeadAds"
import { metaFormConfigSchema, type MetaFormConfigInput } from "../../meta-lead-ads/schemas"
import type { MetaFormDetailDto } from "../../meta-lead-ads/types"
import { suggestTargets } from "../../meta-lead-ads/utils/suggest-targets"
import { MetaFormDestination } from "./MetaFormDestination"
import { MetaFormMapping } from "./MetaFormMapping"

export function MetaFormDialog({ formId, onClose }: { formId: string; onClose: () => void }) {
    const detail = useMetaForm(formId)
    if (detail.data) return <ConfigureForm key={detail.data.id} detail={detail.data} onClose={onClose} />
    return (
        <Modal open onOpenChange={(open) => !open && onClose()} icon={ClipboardList} title="Configurar formulário" size="lg">
            {detail.isError ? <ErrorState title="Não foi possível carregar o formulário" description={apiErrorMessage(detail.error, "Tente novamente.")} onRetry={() => void detail.refetch()} /> : <Skeleton shape="rect" height="16rem" />}
        </Modal>
    )
}

/** Primeira configuração: sugere só o que a Meta tipou; quem configura confere antes de salvar. */
function initialValues({ configuracao, perguntas, avisos, colunas, filiais }: MetaFormDetailDto): MetaFormConfigInput {
    if (configuracao) {
        const questions = new Set(perguntas.map((item) => item.chave))
        const boxes = new Set(avisos.map((item) => item.chave))
        return { ...configuracao, campos: configuracao.campos.filter((item) => questions.has(item.pergunta)), autorizacoes: configuracao.autorizacoes.filter((item) => boxes.has(item.aviso)) }
    }
    return { campos: suggestTargets(perguntas), autorizacoes: [], coluna: colunas[0]?.id ?? "", filialId: filiais.length === 1 ? filiais[0].id : null, distribuicao: "carteira", alternativa: "sem_responsavel", vendedorId: null, rodizio: [] }
}

function ConfigureForm({ detail, onClose }: { detail: MetaFormDetailDto; onClose: () => void }) {
    const save = useConfigureForm()
    const form = useForm<MetaFormConfigInput>({ resolver: zodResolver(metaFormConfigSchema), mode: "onChange", defaultValues: initialValues(detail) })
    const submit = form.handleSubmit(async (configuracao) => {
        try {
            await save.mutateAsync({ id: detail.id, versao: detail.versao, configuracao })
            toast.success("Formulário configurado")
            onClose()
        } catch (error) {
            if (!applyServerFieldErrors(form.setError, error)) toast.error(apiErrorMessage(error, "Não foi possível salvar a configuração."))
        }
    })
    return (
        <Modal
            open
            onOpenChange={(open) => !open && !save.isPending && onClose()}
            icon={ClipboardList}
            title={`Configurar ${detail.nome}`}
            description="Diga o que cada pergunta preenche no CRM e para onde vai a oportunidade."
            size="lg"
            footer={
                <>
                    <Button type="button" disabled={save.isPending} onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="submit" form="meta-form-config" appearance="primary" isLoading={save.isPending}>
                        Salvar configuração
                    </Button>
                </>
            }
        >
            <FormProvider {...form}>
                <form id="meta-form-config" className="space-y-6" noValidate onSubmit={(event) => void submit(event)}>
                    <MetaFormMapping detail={detail} />
                    <MetaFormDestination detail={detail} />
                </form>
            </FormProvider>
        </Modal>
    )
}
