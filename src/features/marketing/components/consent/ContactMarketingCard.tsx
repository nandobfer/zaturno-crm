"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion } from "framer-motion"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { CONSENT_PURPOSE_LABELS, CONSENT_SOURCE_LABELS, CONSENT_STATE_LABELS, type ConsentPurpose } from "../../constants"
import { useContactConsents, useRevokeConsent } from "../../hooks/useMarketing"
import type { ConsentStatusDto, ContactConsentsDto } from "../../types"
import { ConsentRegisterDialog } from "./ConsentRegisterDialog"
import { ContactPrivacyDialog } from "./ContactPrivacyDialog"

const day = (iso: string) => format(new Date(iso), "dd/MM/yyyy", { locale: ptBR })

/** Autorização publicitária de um contato, com registro, revogação e privacidade conforme a permissão. */
export function ContactMarketingCard({ contact }: { contact: { id: string; nome: string } }) {
    const { can, canAny } = usePermissions()
    const [privacyOpen, setPrivacyOpen] = useState(false)
    return (
        <div className="space-y-2 rounded-lg border p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 font-medium wrap-anywhere">{contact.nome}</p>
                {can("marketing.privacy") && (
                    <Button type="button" size="sm" appearance="subtle" onClick={() => setPrivacyOpen(true)}>
                        Dados publicitários
                    </Button>
                )}
            </div>
            {canAny(["marketing.view", "marketing.consent"]) && <Consents contact={contact} canManage={can("marketing.consent")} />}
            {can("marketing.privacy") && <ContactPrivacyDialog contact={contact} open={privacyOpen} onOpenChange={setPrivacyOpen} />}
        </div>
    )
}

function Consents({ contact, canManage }: { contact: { id: string; nome: string }; canManage: boolean }) {
    const consents = useContactConsents(contact.id)
    const revoke = useRevokeConsent(contact.id)
    const [registering, setRegistering] = useState(false)
    const [revoking, setRevoking] = useState<ConsentPurpose | null>(null)
    const [historyOpen, setHistoryOpen] = useState(false)

    if (consents.isLoading) return <Skeleton shape="rect" height="3rem" />
    if (consents.isError || !consents.data) {
        return (
            <p role="alert" className="flex flex-wrap items-center gap-2 text-danger">
                {apiErrorMessage(consents.error, "Não foi possível carregar a autorização.")}
                <Button type="button" size="sm" appearance="subtle" onClick={() => void consents.refetch()}>
                    Tentar novamente
                </Button>
            </p>
        )
    }
    const data = consents.data
    return (
        <>
            <ul className="space-y-1.5">
                {data.situacao.map((status) => (
                    <StatusRow key={status.finalidade} status={status} onRevoke={canManage && status.estado === "autorizada" ? () => setRevoking(status.finalidade) : undefined} />
                ))}
            </ul>
            <div className="flex flex-wrap gap-2">
                {canManage && (
                    <Button type="button" size="sm" onClick={() => setRegistering(true)}>
                        Registrar manifestação
                    </Button>
                )}
                {data.historico.length > 0 && (
                    <Button type="button" size="sm" appearance="subtle" aria-expanded={historyOpen} onClick={() => setHistoryOpen((open) => !open)}>
                        {historyOpen ? "Ocultar histórico" : `Histórico (${data.historico.length})`}
                    </Button>
                )}
            </div>
            <AnimatePresence initial={false}>
                {historyOpen && (
                    <motion.div key="historico" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                        <History data={data} />
                    </motion.div>
                )}
            </AnimatePresence>
            {registering && <ConsentRegisterDialog contact={contact} data={data} onClose={() => setRegistering(false)} />}
            <ConfirmDialog
                open={revoking !== null}
                onOpenChange={(open) => !open && setRevoking(null)}
                title={`Revogar a autorização de ${contact.nome}?`}
                description={`${revoking ? CONSENT_PURPOSE_LABELS[revoking] : ""}: o uso dos dados publicitários para na hora. Para voltar a usar, será preciso uma nova manifestação do contato.`}
                confirmLabel="Revogar autorização"
                errorMessage="Não foi possível revogar. Tente de novo."
                onConfirm={async () => {
                    if (!revoking) return
                    await revoke.mutateAsync(revoking)
                    toast.success("Autorização revogada")
                }}
            />
        </>
    )
}

function StatusRow({ status, onRevoke }: { status: ConsentStatusDto; onRevoke?: () => void }) {
    return (
        <li className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
                <p>{CONSENT_PURPOSE_LABELS[status.finalidade]}</p>
                <p className={cn("text-muted-foreground", status.estado === "autorizada" && "text-success")}>
                    {CONSENT_STATE_LABELS[status.estado]}
                    {status.estado === "autorizada" && status.validaAte && ` até ${day(status.validaAte)}`}
                </p>
                {status.conflito && <p className="text-warning">Há manifestações divergentes depois da união de cadastros: registre uma nova.</p>}
            </div>
            {onRevoke && (
                <Button type="button" size="sm" appearance="danger-subtle" onClick={onRevoke}>
                    Revogar
                </Button>
            )}
        </li>
    )
}

function History({ data }: { data: ContactConsentsDto }) {
    return (
        <ul className="max-h-60 space-y-2 overflow-y-auto border-t pt-2" aria-label="Histórico de manifestações">
            {data.historico.map((item) => (
                <li key={item.id}>
                    <p className="font-medium">
                        {CONSENT_STATE_LABELS[item.estado]} · {CONSENT_PURPOSE_LABELS[item.finalidade]}
                    </p>
                    <p className="text-muted-foreground">
                        {format(new Date(item.manifestadaEm), "dd/MM/yyyy HH:mm", { locale: ptBR })} · {CONSENT_SOURCE_LABELS[item.fonte]} · {item.textoVersao > 0 ? `texto versão ${item.textoVersao}` : "sem texto apresentado"}
                    </p>
                    <p className="wrap-anywhere text-muted-foreground">Prova: {item.evidenciaRef}</p>
                    {item.registradaPorNome && <p className="text-muted-foreground">Registrada por {item.registradaPorNome}</p>}
                </li>
            ))}
        </ul>
    )
}
