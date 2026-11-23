"use client"

import { useState } from "react"
import { Archive, ArchiveRestore } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Switch } from "@/components/zaturno/switch"
import { useGuideStatus } from "@/features/guides/hooks/useGuidesAdmin"
import type { GuideDetailDto } from "@/features/guides/types"

/** Ativo (exige versão publicada), arquivar (com confirmação) e desarquivar. Guia inativo ou arquivado não aparece para ninguém. */
export function GuideStatusControls({ detail, canEdit }: { detail: GuideDetailDto; canEdit: boolean }) {
    const status = useGuideStatus(detail.id)
    const [confirming, setConfirming] = useState(false)
    if (detail.arquivado) {
        return canEdit ? (
            <Button type="button" size="sm" iconBefore={ArchiveRestore} isLoading={status.isPending} onClick={() => status.mutate({ rev: detail.rev, arquivado: false })}>
                Desarquivar
            </Button>
        ) : null
    }
    return (
        <div className="flex items-center gap-200">
            <Switch
                label="Ativo"
                checked={detail.ativo}
                disabled={!canEdit || detail.versaoAtiva == null}
                isLoading={status.isPending}
                helperText={detail.versaoAtiva == null ? "Publique para ativar" : undefined}
                onCheckedChange={(checked) => status.mutate({ rev: detail.rev, ativo: checked })}
            />
            {canEdit && (
                <ConfirmDialog
                    open={confirming}
                    onOpenChange={setConfirming}
                    title="Arquivar este guia?"
                    description="O guia some para todos e da lista de conversas do assistente, e a tela fica livre para outro guia. As versões continuam no histórico."
                    confirmLabel="Arquivar guia"
                    appearance="danger"
                    onConfirm={() => status.mutateAsync({ rev: detail.rev, arquivado: true }).then(() => undefined)}
                    trigger={
                        <Button type="button" size="sm" appearance="subtle" iconBefore={Archive}>
                            Arquivar
                        </Button>
                    }
                />
            )}
        </div>
    )
}
