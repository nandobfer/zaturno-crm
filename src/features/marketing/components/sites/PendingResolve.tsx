"use client"

import { useState } from "react"
import { UserSearch } from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { usePendingSubmission, useResolvePending } from "../../hooks/useMarketingSites"
import { FORM_FIELD_LABELS, FORM_FIELDS } from "../../sites/constants"
import type { PendingResolveInput } from "../../sites/schemas"
import type { PendingSubmissionDto } from "../../sites/types"
import { announceOutcome } from "./PendingDialog"

/** Resolução de um recebimento: escolher o contato, corrigir o celular ou descartar. */
export function PendingResolve({ item, onBack, onClose }: { item: PendingSubmissionDto; onBack: () => void; onClose: () => void }) {
    const detail = usePendingSubmission(item.id)
    const resolve = useResolvePending()
    const [celular, setCelular] = useState("")
    const [discarding, setDiscarding] = useState(false)
    const run = async (input: PendingResolveInput) => {
        announceOutcome(await resolve.mutateAsync({ id: item.id, ...input }))
        onBack()
    }
    const attempt = (input: PendingResolveInput) => void run(input).catch((error: unknown) => toast.error(apiErrorMessage(error, "Não foi possível resolver.")))

    return (
        <>
            <Modal
                open
                size="lg"
                onOpenChange={(open) => !open && !resolve.isPending && onClose()}
                icon={UserSearch}
                title={item.titulo}
                description={item.acao}
                footer={
                    <>
                        <Button type="button" disabled={resolve.isPending} onClick={onBack}>
                            Voltar
                        </Button>
                        <Button type="button" appearance="danger-subtle" disabled={resolve.isPending} onClick={() => setDiscarding(true)}>
                            Descartar
                        </Button>
                    </>
                }
            >
                {detail.isLoading ? (
                    <Skeleton shape="rect" height="8rem" />
                ) : detail.isError || !detail.data ? (
                    <ErrorState title="Não foi possível abrir o recebimento" description={apiErrorMessage(detail.error, "Tente novamente.")} onRetry={() => void detail.refetch()} />
                ) : (
                    <div className="space-y-5 text-sm">
                        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Dados enviados">
                            {FORM_FIELDS.filter((field) => detail.data.campos[field]).map((field) => (
                                <div key={field}>
                                    <dt className="text-xs text-subtle">{FORM_FIELD_LABELS[field]}</dt>
                                    <dd className="wrap-anywhere">{detail.data.campos[field]}</dd>
                                </div>
                            ))}
                        </dl>
                        {detail.data.candidatos.length > 0 && (
                            <ul className="space-y-2" aria-label="Contatos com o mesmo número">
                                {detail.data.candidatos.map((contact) => (
                                    <li key={contact.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                                        <span className="min-w-0 wrap-anywhere">
                                            {contact.nome}
                                            <span className="text-subtle"> · {contact.clienteNome ?? "sem cliente"}</span>
                                        </span>
                                        <Button type="button" size="sm" disabled={resolve.isPending} onClick={() => attempt({ acao: "escolher_contato", contactId: contact.id })}>
                                            Usar este contato
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <form
                            className="space-y-3"
                            noValidate
                            onSubmit={(event) => {
                                event.preventDefault()
                                attempt({ acao: "corrigir_celular", celular })
                            }}
                        >
                            <TextField label="Celular correto" inputMode="tel" placeholder="(45) 99988-7766" value={celular} onChange={(event) => setCelular(event.target.value)} />
                            <Button type="submit" appearance="primary" disabled={celular.replace(/\D/g, "").length < 10} isLoading={resolve.isPending}>
                                Usar este celular
                            </Button>
                        </form>
                    </div>
                )}
            </Modal>
            <ConfirmDialog
                open={discarding}
                onOpenChange={setDiscarding}
                title="Descartar este recebimento?"
                description="Os dados enviados são apagados e nenhuma oportunidade é criada. Não dá para desfazer."
                confirmLabel="Descartar recebimento"
                errorMessage="Não foi possível descartar. Tente novamente."
                onConfirm={() => run({ acao: "descartar" })}
            />
        </>
    )
}
