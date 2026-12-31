"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EXTERNAL_VALIDATION_NOTICE, SHARED_DATA } from "../../google-ads/constants"
import type { GoogleDeliveryDto } from "../../google-ads/types"
import { useRetryDelivery, useValidateDelivery } from "../../hooks/useGoogleAds"
import { ConversionStatus, formatWhen, Impediments } from "../conversions/ConversionStatus"

export type GoogleDeliverySummary = Omit<GoogleDeliveryDto, "tentativas">

const MODE_LABELS = { simulacao: "Simulação local", validacao_externa: "Validação com o Google", transmissao: "Envio real" } as const satisfies Record<GoogleDeliveryDto["modo"], string>

function Confirmation({ delivery, kind, onClose }: { delivery: GoogleDeliverySummary; kind: "validar" | "repetir"; onClose: () => void }) {
    const validate = useValidateDelivery()
    const retry = useRetryDelivery()
    const [tentativa]=useState(delivery.tentativa)
    const uncertain = delivery.situacao === "incerto"
    const destination = `${delivery.contaNome} › ${delivery.acaoNome}`
    // O destino é o da abertura: se o vínculo mudar por baixo, o servidor recusa e a pessoa confere de novo.
    const [seen] = useState(delivery.validacao)
    const copy =
        kind === "validar"
            ? { title: "Validar com o Google?", description: `Destino: ${seen?.contaNome} › ${seen?.acaoNome}. ${EXTERNAL_VALIDATION_NOTICE} Dados: ${SHARED_DATA}.`, label: "Validar com o Google", done: "Validação iniciada" }
            : uncertain
              ? { title: "Enviar de novo?", description: `O Google pode já ter recebido este acontecimento. Confirme só depois de conferir em ${destination} que ele não chegou.`, label: "Conferi, enviar de novo", done: "Reprocessamento solicitado" }
              : delivery.modo === "transmissao"
                ? { title: "Enviar de novo?", description: `O acontecimento é avaliado de novo e, se estiver tudo certo, enviado a ${destination}.`, label: "Enviar de novo", done: "Reprocessamento solicitado" }
                : { title: "Simular de novo?", description: "O acontecimento é avaliado de novo só no CRM. Nada é enviado ao Google.", label: "Simular de novo", done: "Nova simulação iniciada" }
    return (
        <ConfirmDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={copy.title}
            description={kind === "validar" ? copy.description : `${MODE_LABELS[delivery.modo]} · ${destination}. ${copy.description}`}
            confirmLabel={copy.label}
            appearance={uncertain && kind === "repetir" ? "danger" : "primary"}
            errorMessage="Não foi possível iniciar. A situação pode ter mudado: feche, confira e tente de novo."
            onConfirm={async () => {
                if (kind === "validar") {
                    if (seen) await validate.mutateAsync({ id: delivery.id, vinculoId: seen.vinculoId, configuracao: seen.configuracao })
                } else await retry.mutateAsync({ id: delivery.id, confirmarIncerto: uncertain,tentativa })
                toast.success(copy.done)
                onClose()
            }}
        />
    )
}

/** Situação de um acontecimento num destino do Google, com o que impede, o que fazer e os comandos permitidos. */
export function GoogleDelivery({ delivery }: { delivery: GoogleDeliverySummary }) {
    const [confirming, setConfirming] = useState<"validar" | "repetir" | null>(null)
    return (
        <div className="space-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
                <ConversionStatus status={delivery.situacao} />
                <span className="text-xs text-subtle">{MODE_LABELS[delivery.modo]}</span>
            </div>
            <p className="wrap-anywhere text-xs">
                {delivery.contaNome} › {delivery.acaoNome}
            </p>
            <Impediments items={delivery.impedimentos} />
            {delivery.motivo && <p className="text-xs text-subtle">{delivery.motivo}</p>}
            {delivery.avisos.map((aviso) => (
                <p key={aviso} className="text-xs text-subtle">
                    {aviso}
                </p>
            ))}
            {(delivery.ultimaEm || delivery.proximaEm) && (
                <p className="text-xs text-subtle">{[delivery.ultimaEm && `Última atualização em ${formatWhen(delivery.ultimaEm)}`, delivery.proximaEm && `próxima verificação a partir de ${formatWhen(delivery.proximaEm)}`].filter(Boolean).join(" · ")}</p>
            )}
            {delivery.correcaoExterna && <Alert appearance="warning">Este marco foi desfeito ou unificado depois do envio. O Google não aceita retirar a conversão por aqui: corrija direto no Google Ads.</Alert>}
            {(delivery.validacao || delivery.podeRepetir) && (
                <div className="flex flex-wrap gap-2">
                    {delivery.validacao && (
                        <Button type="button" size="sm" onClick={() => setConfirming("validar")}>
                            Validar com o Google
                        </Button>
                    )}
                    {delivery.podeRepetir && (
                        <Button type="button" size="sm" onClick={() => setConfirming("repetir")}>
                            {delivery.modo === "transmissao" ? "Enviar de novo" : "Simular de novo"}
                        </Button>
                    )}
                </div>
            )}
            {confirming && <Confirmation delivery={delivery} kind={confirming} onClose={() => setConfirming(null)} />}
        </div>
    )
}
