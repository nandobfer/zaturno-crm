"use client"

import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useGuideVersion } from "@/features/guides/hooks/useGuidesAdmin"
import { GuideContentPreview } from "./GuideContentPreview"

/** "Ver" uma versão do histórico (somente leitura, com os destaques e a prévia na tela). */
export function GuideVersionModal({ guideId, rota, versao, onClose }: { guideId: string; rota: string; versao: number | null; onClose: () => void }) {
    const query = useGuideVersion(guideId, versao)
    return (
        <Modal open={versao !== null} onOpenChange={(open) => !open && onClose()} title={`Versão ${versao ?? ""}`} description={query.data?.notas || undefined} size="lg">
            {query.isLoading ? (
                <Skeleton shape="rect" height="12rem" />
            ) : query.isError || !query.data ? (
                <ErrorState title="Não foi possível carregar a versão" onRetry={() => void query.refetch()} />
            ) : (
                <GuideContentPreview rota={rota} content={query.data.conteudo} />
            )}
        </Modal>
    )
}
