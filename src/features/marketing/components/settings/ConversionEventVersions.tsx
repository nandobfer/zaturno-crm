"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { History } from "lucide-react"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import type { ConversionEventDto } from "../../conversions/types"
import { useEventVersions } from "../../hooks/useMarketingEvents"

const when = (iso: string) => format(new Date(iso), "dd/MM/yyyy HH:mm", { locale: ptBR })

/** Versões do evento, da mais nova para a mais antiga, com o período em que cada uma valeu. */
export function ConversionEventVersions({ event, onClose }: { event: ConversionEventDto; onClose: () => void }) {
    const versions = useEventVersions(event.id)
    return (
        <Modal open onOpenChange={(open) => !open && onClose()} icon={History} title={`Histórico de ${event.nome}`} description="Cada conversão guarda a versão que valia quando o fato aconteceu.">
            {versions.isLoading ? (
                <Skeleton shape="rect" height="10rem" />
            ) : versions.isError || !versions.data ? (
                <ErrorState title="Não foi possível carregar o histórico" description={apiErrorMessage(versions.error, "Tente novamente.")} onRetry={() => void versions.refetch()} />
            ) : (
                <ol className="space-y-3" aria-label="Versões do evento">
                    {versions.data.map((item) => (
                        <li key={item.versao} className="space-y-1 rounded-lg border p-3 text-sm">
                            <p className="text-xs text-muted-foreground">
                                Versão {item.versao} · {item.ativo ? "ativo" : "desativado"} · {when(item.inicio)} {item.fim ? `até ${when(item.fim)}` : "em diante"}
                                {item.autorNome ? ` · ${item.autorNome}` : ""}
                            </p>
                            <p className="font-medium wrap-anywhere">{item.nome}</p>
                            {item.descricao && <p className="text-xs text-muted-foreground wrap-anywhere">{item.descricao}</p>}
                            <p className="wrap-anywhere">{item.resumo}</p>
                        </li>
                    ))}
                </ol>
            )}
        </Modal>
    )
}
