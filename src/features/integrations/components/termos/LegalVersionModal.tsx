"use client"

import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { useLegalVersion } from "@/features/legal/hooks/useLegal"
import { LegalTexts } from "@/features/legal/components/LegalTexts"
import { formatLegalDateTime } from "@/features/legal/utils/format"

/** Texto de uma versão publicada (o "Ver" do histórico). */
export function LegalVersionModal({ versao, onClose }: { versao: number | null; onClose: () => void }) {
    const query = useLegalVersion(versao)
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
                <LegalTexts termosDeUso={data.termosDeUso} politicaPrivacidade={data.politicaPrivacidade} scrollable />
            ) : (
                <Skeleton shape="rect" height="16rem" />
            )}
        </Modal>
    )
}
