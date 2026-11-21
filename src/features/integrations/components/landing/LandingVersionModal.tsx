"use client"

import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { useLandingVersion } from "@/features/landing/hooks/useLanding"
import type { LandingVersionDto } from "@/features/landing/types"
import { formatLegalDateTime } from "@/features/legal/utils/format"
import { LandingVersionPreview } from "./LandingVersionPreview"

/** Conteúdo de uma versão publicada (o "Ver" do histórico), com "Restaurar no rascunho" para quem publica. */
export function LandingVersionModal({ versao, onClose, onRestore }: { versao: number | null; onClose: () => void; onRestore?: (version: LandingVersionDto) => void }) {
    const query = useLandingVersion(versao)
    const data = query.data
    return (
        <Modal
            open={versao !== null}
            onOpenChange={(open) => !open && onClose()}
            size="lg"
            icon="file-text"
            title={`Versão ${versao ?? ""}`}
            description={data ? `Publicada em ${formatLegalDateTime(data.publicadoEm)}${data.publicadoPorNome ? ` por ${data.publicadoPorNome}` : ""}` : "Carregando…"}
        >
            {query.isError ? (
                <p role="alert" className="text-body text-danger">
                    {apiErrorMessage(query.error, "Não foi possível carregar a versão")}
                </p>
            ) : data ? (
                <div className="flex flex-col gap-300">
                    <div className="max-h-[60vh] overflow-y-auto pr-100">
                        <LandingVersionPreview content={data.conteudo} />
                    </div>
                    {onRestore && (
                        <div className="flex justify-end border-t border-default pt-300">
                            <Button type="button" appearance="primary" iconBefore="archive-restore" onClick={() => onRestore(data)}>
                                Restaurar no rascunho
                            </Button>
                        </div>
                    )}
                </div>
            ) : (
                <Skeleton shape="rect" height="16rem" />
            )}
        </Modal>
    )
}
