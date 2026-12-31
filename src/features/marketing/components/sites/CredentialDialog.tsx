"use client"

import { useState } from "react"
import { KeyRound } from "lucide-react"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Modal } from "@/components/zaturno/modal"
import { apiErrorMessage } from "@/lib/api"
import { formatDateTime } from "@/features/funnel/utils/lead-table-columns"
import { useIssueCredential, useRevokeCredential } from "../../hooks/useMarketingSites"
import type { MarketingSiteDto } from "../../sites/types"
import { CopyBlock } from "../CopyBlock"

/** Credencial privada do site: o valor aparece uma vez, logo depois de gerado. */
export function CredentialDialog({ site, onClose }: { site: MarketingSiteDto; onClose: () => void }) {
    const issue = useIssueCredential()
    const revoke = useRevokeCredential()
    const [value, setValue] = useState<string | null>(null)
    const [confirming, setConfirming] = useState<"trocar" | "revogar" | null>(null)
    const generate = async () => {
        const result = await issue.mutateAsync({ id: site.id, operacao: site.credencial ? "trocar" : "emitir" })
        setValue(result.credencial)
        setConfirming(null)
    }
    const first = () => void generate().catch((error: unknown) => toast.error(apiErrorMessage(error, "Não foi possível gerar a credencial.")))

    return (
        <>
            <Modal
                open
                onOpenChange={(open) => !open && onClose()}
                icon={KeyRound}
                title={`Credencial de ${site.nome}`}
                description="Autoriza só o envio de formulários deste site pelo servidor dele."
                footer={
                    <>
                        <Button type="button" onClick={onClose}>
                            Fechar
                        </Button>
                        {!value && site.credencial && (
                            <>
                                <Button type="button" appearance="danger-subtle" onClick={() => setConfirming("revogar")}>
                                    Revogar credencial
                                </Button>
                                <Button type="button" appearance="primary" onClick={() => setConfirming("trocar")}>
                                    Trocar credencial
                                </Button>
                            </>
                        )}
                        {!value && !site.credencial && (
                            <Button type="button" appearance="primary" isLoading={issue.isPending} onClick={first}>
                                Gerar credencial
                            </Button>
                        )}
                    </>
                }
            >
                {value ? (
                    <div className="space-y-3">
                        <CopyBlock label="Credencial" value={value} />
                        <Alert appearance="warning">Copie agora: ela não aparece de novo. Guarde-a só no servidor do site, nunca no código da página.</Alert>
                    </div>
                ) : site.credencial ? (
                    <p className="text-sm">
                        Credencial <code className="font-mono">{site.credencial.prefixo}…</code> gerada em {formatDateTime(site.credencial.criadaEm)}.
                    </p>
                ) : (
                    <p className="text-sm text-subtle">Este site ainda não tem credencial. Ela só é necessária para enviar pela API.</p>
                )}
            </Modal>
            <ConfirmDialog
                open={confirming !== null}
                onOpenChange={(open) => !open && setConfirming(null)}
                title={confirming === "revogar" ? "Revogar a credencial?" : "Trocar a credencial?"}
                description={confirming === "revogar" ? "Os envios pela API deste site param na hora. O script continua funcionando." : "A credencial atual para de funcionar na hora. Atualize o servidor do site com a nova."}
                confirmLabel={confirming === "revogar" ? "Revogar" : "Gerar nova credencial"}
                appearance="danger"
                errorMessage="Não foi possível concluir. Tente novamente."
                onConfirm={async () => {
                    if (confirming === "trocar") return generate()
                    await revoke.mutateAsync(site.id)
                    toast.success("Credencial revogada")
                    onClose()
                }}
            />
        </>
    )
}
