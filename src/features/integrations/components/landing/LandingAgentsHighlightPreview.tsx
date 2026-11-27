"use client"

import { useState } from "react"
import { useReducedMotion } from "framer-motion"
import { ChevronDown, Menu } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import type { AgentsHighlightConfig } from "@/features/landing/agents-highlight-schema"
import { AgentsHighlight, AgentsHighlightDot } from "@/features/landing/components/AgentsHighlight"
import { useAgentsHighlight } from "@/features/landing/hooks/useAgentsHighlight"

/** O botão e o menu do celular de mentira, no clima escuro da página, com o destaque do rascunho (sem o "já vi"). */
function PreviewStage({ config }: { config: AgentsHighlightConfig }) {
    const state = useAgentsHighlight(config, { preview: true })
    return (
        <div className="flex items-center justify-center gap-600">
            <AgentsHighlight state={state} open={false}>
                <span className="inline-flex items-center gap-050 rounded-100 text-body font-medium text-subtle">
                    Agentes
                    <ChevronDown aria-hidden className="size-icon-sm" />
                </span>
            </AgentsHighlight>
            {config.ativo && config.celular && (
                <span className="relative inline-flex size-400 items-center justify-center rounded-100 text-subtle">
                    <Menu aria-hidden className="size-icon-sm" />
                    <AgentsHighlightDot state={state} open={false} />
                </span>
            )}
        </div>
    )
}

/** Prévia ao vivo do destaque do botão "Agentes" (ZC-61): reage a cada mudança do rascunho e repete sob pedido. */
export function LandingAgentsHighlightPreview({ config }: { config: AgentsHighlightConfig }) {
    const reduced = useReducedMotion()
    const [round, setRound] = useState(0)
    return (
        <div className="flex flex-col gap-100" data-testid="landing-highlight-preview">
            <div className="flex items-center justify-between gap-150">
                <p className="text-body-small font-medium text-default">Prévia</p>
                <Button type="button" size="sm" iconBefore="rotate-ccw" disabled={!config.ativo} onClick={() => setRound((value) => value + 1)}>
                    Repetir a chamada
                </Button>
            </div>
            <div
                data-theme="dark"
                data-brand="zaturno"
                style={{ colorScheme: "dark" }}
                className="flex min-h-1000 items-center justify-center rounded-200 border border-default bg-surface p-300 text-default"
                role="group"
                aria-label="Prévia do botão Agentes"
            >
                <PreviewStage key={`${round}-${JSON.stringify(config)}`} config={config} />
            </div>
            {reduced && <p className="text-body-small text-subtle">Este aparelho pede movimento reduzido: a prévia mostra o realce parado, como os visitantes que pedem o mesmo.</p>}
            {!config.ativo && <p className="text-body-small text-subtle">Desligado: o botão fica como sempre foi.</p>}
        </div>
    )
}
