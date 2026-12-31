"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Lozenge } from "@/components/zaturno/lozenge"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { MAPPING_STATUS_LABELS, PRIMARY_ACTION_NOTICE, SHARED_DATA, type MappingStatus } from "../../google-ads/constants"
import type { GoogleMappingDto } from "../../google-ads/types"
import { useActivateMapping, usePauseMapping } from "../../hooks/useGoogleAds"
import { formatWhen } from "../conversions/ConversionStatus"

const APPEARANCE = { simulando: "information", enviando: "success", pausado: "neutral", atencao: "warning" } as const satisfies Record<MappingStatus, string>
type Confirming = "ativar" | "pausar" | "retomar"

function MappingConfirmation({ mapping, kind, onClose }: { mapping: GoogleMappingDto; kind: Confirming; onClose: () => void }) {
    const activate = useActivateMapping()
    const pause = usePauseMapping()
    const destination = `${mapping.contaNome} › ${mapping.acaoNome}`
    // A confirmação vale para o que a pessoa leu ao abrir: outra versão é recusada pelo servidor.
    const [seen] = useState({ id: mapping.id, versao: mapping.versao, configuracao: mapping.configuracao })
    const copy = {
        ativar: {
            title: `Ativar o envio de “${mapping.evento.nome}”?`,
            description: (
                <span className="block space-y-2">
                    <span className="block">
                        Destino: <strong>{destination}</strong>. Origem: {mapping.origem.nome}.
                    </span>
                    <span className="block">Os próximos acontecimentos autorizados passam a ser enviados ao Google com: {SHARED_DATA}. Os anteriores não são enviados.</span>
                    {mapping.primaria && <span className="block">{PRIMARY_ACTION_NOTICE}</span>}
                </span>
            ),
            label: "Ativar envio",
            done: "Envio ativado",
        },
        pausar: { title: `Pausar “${mapping.evento.nome}”?`, description: "Nada mais é avaliado nem enviado por este vínculo. O que acontecer durante a pausa não é recuperado.", label: "Pausar vínculo", done: "Vínculo pausado" },
        retomar: { title: `Retomar “${mapping.evento.nome}”?`, description: "Os próximos acontecimentos voltam a ser avaliados em simulação local.", label: "Retomar vínculo", done: "Vínculo retomado" },
    }[kind]
    return (
        <ConfirmDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            appearance={kind === "pausar" ? "danger" : "primary"}
            errorMessage="Não foi possível concluir. O vínculo pode ter mudado: feche, confira e tente de novo."
            onConfirm={async () => {
                if (kind === "ativar") await activate.mutateAsync(seen)
                else await pause.mutateAsync({ id: seen.id, versao: seen.versao, pausado: kind === "pausar" })
                toast.success(copy.done)
                onClose()
            }}
        />
    )
}

function nextStep(mapping: GoogleMappingDto): string | null {
    if (mapping.modo === "transmissao" || mapping.situacao === "pausado") return null
    if (!mapping.validadaEm) return "Para ativar o envio, valide com o Google um acontecimento deste vínculo na lista de envios abaixo."
    return `Validado com o Google em ${formatWhen(mapping.validadaEm)}. Nada é enviado até a ativação.`
}

/** Um vínculo evento → ação, com a situação e o próximo passo. */
export function MappingCard({ mapping, scopeOk, canEdit, onEdit }: { mapping: GoogleMappingDto; scopeOk: boolean; canEdit: boolean; onEdit: () => void }) {
    const { can } = usePermissions()
    const [confirming, setConfirming] = useState<Confirming | null>(null)
    const canManage = can("marketing.manage_sends")
    const canPause = canManage || can("marketing.configure")
    const step = nextStep(mapping)
    return (
        <article className="space-y-3 rounded-xl border p-4" aria-label={`${mapping.evento.nome} em ${mapping.acaoNome}`}>
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                    <h3 className="flex flex-wrap items-center gap-2 text-body font-bold">
                        {mapping.evento.nome}
                        <Lozenge appearance={APPEARANCE[mapping.situacao]}>{MAPPING_STATUS_LABELS[mapping.situacao]}</Lozenge>
                    </h3>
                    <p className="wrap-anywhere text-sm">
                        {mapping.contaNome} › {mapping.acaoNome}
                    </p>
                    <p className="wrap-anywhere text-xs text-subtle">
                        {[mapping.origem.nome, mapping.primaria ? "Ação primária" : "Ação secundária", mapping.ecl && "Conversões otimizadas para leads", !mapping.evento.ativo && "Evento desativado", `desde ${formatWhen(mapping.desde)}`].filter(Boolean).join(" · ")}
                    </p>
                    {mapping.modo === "transmissao" && mapping.ativadoEm && (
                        <p className="text-xs text-subtle">
                            Envio ativado em {formatWhen(mapping.ativadoEm)}
                            {mapping.ativadoPorNome && ` por ${mapping.ativadoPorNome}`}.
                        </p>
                    )}
                </div>
                <div className="flex flex-wrap gap-2">
                    {canManage && mapping.podeAtivar && (
                        <Button type="button" size="sm" appearance="primary" aria-label={`Ativar envio de ${mapping.evento.nome}`} onClick={() => setConfirming("ativar")}>
                            Ativar envio
                        </Button>
                    )}
                    {canEdit && (
                        <Button type="button" size="sm" aria-label={`Editar ${mapping.evento.nome}`} onClick={onEdit}>
                            Editar
                        </Button>
                    )}
                    {mapping.situacao !== "pausado" && canPause && (
                        <Button type="button" size="sm" aria-label={`Pausar ${mapping.evento.nome}`} onClick={() => setConfirming("pausar")}>
                            Pausar
                        </Button>
                    )}
                    {mapping.situacao === "pausado" && mapping.modo === "simulacao" && canManage && scopeOk && (
                        <Button type="button" size="sm" aria-label={`Retomar ${mapping.evento.nome}`} onClick={() => setConfirming("retomar")}>
                            Retomar
                        </Button>
                    )}
                </div>
            </header>
            {mapping.problema && <Alert appearance="warning">{mapping.problema}</Alert>}
            {step && !mapping.problema && <p className="text-sm text-subtle">{step}</p>}
            {canManage && !scopeOk && mapping.modo === "simulacao" && <p className="text-xs text-subtle">Ativar o envio exige acesso a todas as filiais e carteiras da empresa.</p>}
            {confirming && <MappingConfirmation mapping={mapping} kind={confirming} onClose={() => setConfirming(null)} />}
        </article>
    )
}
