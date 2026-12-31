"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { useContactPrivacy, useEraseMarketing } from "../../hooks/useMarketing"
import { OriginBadge } from "../journey/OriginBadge"

interface ContactPrivacyDialogProps {
    contact: { id: string; nome: string }
    open: boolean
    onOpenChange: (open: boolean) => void
}

/** Dados publicitários guardados do contato e a eliminação deles (irreversível, com confirmação). */
export function ContactPrivacyDialog({ contact, open, onOpenChange }: ContactPrivacyDialogProps) {
    const privacy = useContactPrivacy(contact.id, open)
    const erase = useEraseMarketing(contact.id)
    const [confirming, setConfirming] = useState(false)
    const data = privacy.data
    return (
        <>
            <Modal
                open={open && !confirming}
                onOpenChange={onOpenChange}
                title={`Dados publicitários de ${contact.nome}`}
                description="O que o CRM guarda sobre anúncios e publicações que trouxeram este contato."
                footer={
                    <>
                        <Button type="button" onClick={() => onOpenChange(false)}>
                            Fechar
                        </Button>
                        <Button type="button" appearance="danger" disabled={!data} onClick={() => setConfirming(true)}>
                            Eliminar dados publicitários
                        </Button>
                    </>
                }
            >
                {privacy.isLoading ? (
                    <Skeleton shape="rect" height="8rem" />
                ) : privacy.isError || !data ? (
                    <ErrorState title="Não foi possível carregar os dados" description={apiErrorMessage(privacy.error, "Tente novamente.")} onRetry={() => void privacy.refetch()} />
                ) : (
                    <div className="space-y-4 text-sm">
                        <dl className="grid grid-cols-1 gap-3 rounded-lg border p-3 sm:grid-cols-4">
                            <Total label="Interações" value={data.totalInteracoes} />
                            <Total label="Evidências técnicas" value={data.evidencias} />
                            <Total label="Conversões" value={data.conversoes} />
                            <Total label="Manifestações" value={data.manifestacoes} />
                        </dl>
                        {data.interacoes.length === 0 ? (
                            <p className="text-muted-foreground">Nenhuma interação publicitária disponível.</p>
                        ) : (
                            <ul className="max-h-60 space-y-2 overflow-y-auto" aria-label="Interações publicitárias guardadas">
                                {data.interacoes.map((item) => (
                                    <li key={item.id} className="space-y-0.5 text-xs">
                                        <OriginBadge origin={item} />
                                        {item.titulo && <p className="wrap-anywhere">{item.titulo}</p>}
                                        <p className="text-muted-foreground">{format(new Date(item.ocorridaEm), "dd/MM/yyyy HH:mm", { locale: ptBR })}</p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
            </Modal>
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={`Eliminar os dados publicitários de ${contact.nome}?`}
                description="Interações, evidências, conversões e o contexto do anúncio nas mensagens são apagados e não podem ser recuperados. As autorizações são encerradas e só o comprovante fica, pelo prazo da política. Conversas, leads, cotações e propostas não mudam."
                confirmLabel="Eliminar dados publicitários"
                errorMessage="Não foi possível eliminar. Tente de novo."
                onConfirm={async () => {
                    await erase.mutateAsync()
                    toast.success("Dados publicitários eliminados")
                    onOpenChange(false)
                }}
            />
        </>
    )
}

function Total({ label, value }: { label: string; value: number }) {
    return (
        <div>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{value.toLocaleString("pt-BR")}</dd>
        </div>
    )
}
