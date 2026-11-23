"use client"

import { useState } from "react"
import { Monitor } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { guideRouteByPattern } from "@/features/guides/catalog/routes"
import { guideTargetById } from "@/features/guides/catalog/targets"
import { GUIDE_PREVIEW_PARAM } from "@/features/guides/constants"
import type { GuideContent } from "@/features/guides/schemas"
import { newNonce, storePreview } from "@/features/guides/utils/selection-bridge"
import { canOpenOnScreen, OpenOnScreenDialog, screenUrl } from "./OpenOnScreenDialog"

/** Guia somente leitura (ZC-24): passos com os destaques (caminho legível) e os botões, com "Ver na tela" (prévia). */
export function GuideContentPreview({ rota, content }: { rota: string; content: GuideContent }) {
    const [choosing, setChoosing] = useState(false)
    const openPreview = (slug: string | null) => {
        const nonce = newNonce()
        storePreview(nonce, rota, content)
        const url = screenUrl(rota, slug, GUIDE_PREVIEW_PARAM, nonce)
        if (url) window.open(url, "_blank", "noopener")
        setChoosing(false)
    }
    return (
        <div className="flex flex-col gap-200">
            <ol className="flex flex-col gap-150" aria-label="Passos do guia">
                {content.passos.map((step, index) => (
                    <li key={step.id} className="rounded-100 border border-default px-150 py-100">
                        <p className="text-body font-medium text-default">
                            {index + 1}. {step.titulo}
                            {step.pularSemAlvo && <span className="ml-100 text-body-small text-subtle">(pula quando o elemento não está na tela)</span>}
                        </p>
                        <p className="text-body text-subtle">{step.texto}</p>
                        {step.alvos.length > 0 && (
                            <p className="mt-050 text-body-small text-subtle">
                                Destaca: {step.alvos.map((id, at) => `${at + 1}) ${guideTargetById(id)?.caminho ?? id}`).join("; ")}
                            </p>
                        )}
                        {step.acoes.length > 0 && (
                            <p className="mt-050 text-body-small text-subtle">
                                Botões: {step.acoes.map((action) => `${action.rotulo} → ${guideRouteByPattern(action.destino)?.titulo ?? action.destino}${action.complemento}`).join("; ")}
                            </p>
                        )}
                    </li>
                ))}
            </ol>
            {canOpenOnScreen(rota) && (
                <div>
                    <Button type="button" size="sm" iconBefore={Monitor} onClick={() => setChoosing(true)}>
                        Ver na tela
                    </Button>
                </div>
            )}
            <OpenOnScreenDialog open={choosing} rota={rota} title="Ver o guia na tela" confirmLabel="Abrir prévia" onOpenChange={setChoosing} onConfirm={openPreview} />
        </div>
    )
}
