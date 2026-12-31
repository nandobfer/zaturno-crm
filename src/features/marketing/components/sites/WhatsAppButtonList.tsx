"use client"

import { AnimatePresence, motion } from "framer-motion"
import { listItem } from "@/components/motion/presets"
import { Button } from "@/components/zaturno/button"
import type { MarketingSiteDto, WhatsAppButtonDto } from "../../sites/types"
import { ButtonStatusLozenge, WhatsAppDiagnostics } from "./WhatsAppDiagnostics"

export interface WhatsAppButtonActions {
    onButton: (button: WhatsAppButtonDto | null) => void
    onButtonToggle: (button: WhatsAppButtonDto) => void
    onButtonTest: (button: WhatsAppButtonDto) => void
}

/** Botões de WhatsApp de um site (ZC-97). */
export function WhatsAppButtonList({ site, canConfigure, actions }: { site: MarketingSiteDto; canConfigure: boolean; actions: WhatsAppButtonActions }) {
    return (
        <section className="space-y-2" aria-label={`Botões de WhatsApp de ${site.nome}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold">Botões de WhatsApp ({site.botoes.length})</h4>
                {canConfigure && (
                    <Button type="button" size="sm" iconBefore="plus" onClick={() => actions.onButton(null)}>
                        Novo botão
                    </Button>
                )}
            </div>
            {site.botoes.length === 0 ? (
                <p className="text-sm text-subtle">Nenhum botão cadastrado. Cadastre os links de WhatsApp do site para saber de qual campanha veio cada conversa.</p>
            ) : (
                <ul className="space-y-2">
                    <AnimatePresence mode="popLayout" initial={false}>
                        {site.botoes.map((button) => (
                            <motion.li key={button.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3" aria-label={button.nome}>
                                <div className="min-w-0 space-y-1 text-sm">
                                    <p className="flex flex-wrap items-center gap-2 font-medium">
                                        {button.nome}
                                        <ButtonStatusLozenge situacao={button.situacao} />
                                    </p>
                                    <p className="wrap-anywhere text-xs text-subtle">{[button.identificador, button.numero?.titulo ?? "Número removido", button.numero && (button.numero.canal === "meta" ? "Meta API" : "WhatsApp Web")].filter(Boolean).join(" · ")}</p>
                                    <WhatsAppDiagnostics button={button} />
                                </div>
                                {canConfigure && (
                                    <div className="flex flex-wrap gap-2">
                                        <Button type="button" size="sm" aria-label={`Testar ${button.nome}`} onClick={() => actions.onButtonTest(button)}>
                                            Testar
                                        </Button>
                                        <Button type="button" size="sm" aria-label={`Editar ${button.nome}`} onClick={() => actions.onButton(button)}>
                                            Editar
                                        </Button>
                                        <Button type="button" size="sm" aria-label={`${button.ativo ? "Pausar" : "Ativar"} ${button.nome}`} onClick={() => actions.onButtonToggle(button)}>
                                            {button.ativo ? "Pausar" : "Ativar"}
                                        </Button>
                                    </div>
                                )}
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
        </section>
    )
}
