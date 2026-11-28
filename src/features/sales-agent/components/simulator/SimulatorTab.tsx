"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { FlaskConical, Loader2, MousePointerClick, RotateCcw, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Textarea } from "@/components/ui/textarea"
import { ClientSearchPicker } from "@/features/clients/components/picker/ClientSearchPicker"
import type { SessionState } from "../../engine/types"
import type { SalesAgentConfig } from "../../schemas"
import type { SimulateResult } from "../../services/simulator-service"
import { useSimulateTurn } from "../../hooks/useSalesAgent"
import type { QuotePreviewDto } from "@/features/funnel/types"
import { SIMULATED_QUOTE_FILE, simulatorLogNotice } from "../../constants"
import { SimulatedQuoteDialog } from "./SimulatedQuoteDialog"
import { SimulatorMessage, simulatorBubble as bubble, type SimulatorLine as Line } from "./SimulatorMessage"
import { SimulatorPanel } from "./SimulatorPanel"

const UNSUPPORTED_LINE = "[Mensagem de botão ou lista]"

const newSessionId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `s${Date.now()}${Math.random().toString(16).slice(2)}`)

/**
 * Simulador: conversa com o agente usando a configuração em edição, sem enviar mensagem nem gravar conversa, lead,
 * cotação ou memória. Cada turno gera o log técnico do servidor (ZC-70), agrupado por `sessaoId` e numerado por
 * `turno`. Reiniciar zera a conversa simulada (memórias do contato inclusive) e começa uma sessão nova.
 */
export function SimulatorTab({ config, aiAvailable, aiReason, retencaoDias }: { config: SalesAgentConfig; aiAvailable: boolean; aiReason: string | null; retencaoDias: number }) {
    const simulate = useSimulateTurn()
    const [who, setWho] = useState<"prospect" | "cliente">("prospect")
    const [client, setClient] = useState<{ id: string; nome: string } | null>(null)
    const [grupo, setGrupo] = useState<"jogadas" | "controle">("jogadas")
    const [lines, setLines] = useState<Line[]>([])
    const [state, setState] = useState<SessionState | undefined>(undefined)
    const [memorias, setMemorias] = useState<SimulateResult["memorias"]>([])
    const [result, setResult] = useState<SimulateResult | null>(null)
    const [text, setText] = useState("")
    const [preview, setPreview] = useState<QuotePreviewDto | null>(null)
    const [session, setSession] = useState(() => ({ id: newSessionId(), turno: 0 }))
    const ended = Boolean(result?.passagem)

    const reset = () => {
        setSession({ id: newSessionId(), turno: 0 })
        setLines([])
        setState(undefined)
        setMemorias([])
        setResult(null)
        setPreview(null)
    }
    /** `nao_suportada` (ZC-69): simula a mensagem de botão ou lista de outro robô. */
    const send = async (tipo: "texto" | "nao_suportada" = "texto") => {
        const mensagem = tipo === "texto" ? text.trim() : ""
        if ((tipo === "texto" && !mensagem) || simulate.isPending || ended) return
        // A mensagem sem texto não vai ao histórico (como no atendimento, só falas em texto).
        const historico = lines.filter((line) => !(line.tipo === "texto" && line.naoSuportada)).map((line) => ({ autor: line.autor, texto: line.texto }))
        setLines((current) => [...current, tipo === "texto" ? { id: `c${Date.now()}`, tipo: "texto", autor: "cliente", texto: mensagem } : { id: `c${Date.now()}`, tipo: "texto", autor: "cliente", texto: UNSUPPORTED_LINE, naoSuportada: true }])
        if (tipo === "texto") setText("")
        const turno = session.turno + 1
        setSession((current) => ({ ...current, turno }))
        const response = await simulate.mutateAsync({ config, clientId: who === "cliente" ? (client?.id ?? null) : null, grupo, historico, tipo, mensagem, estado: state, memorias, sessaoId: session.id, turno }).catch(() => null)
        if (!response) return
        setState(response.estado)
        setMemorias(response.memorias)
        setResult(response)
        const now = Date.now()
        const replies = [...response.mensagens, ...(response.passagem ? [response.passagem.mensagem] : [])]
        // Documentos da base consultados: abaixo da última resposta do agente (o cliente nunca vê).
        const documentos = response.painel.documentos ?? []
        const texts = replies.map((texto, index): Line => ({ id: `a${now}-${index}`, tipo: "texto", autor: "agente", texto, ...(index === replies.length - 1 && documentos.length ? { documentos } : {}) }))
        // Como no atendimento: o PDF da cotação sai depois das mensagens.
        const quote: Line[] = response.cotacao ? [{ id: `q${now}`, tipo: "cotacao", autor: "agente", texto: `[Cotação enviada em PDF: ${SIMULATED_QUOTE_FILE}]`, documento: response.cotacao.documento }] : []
        setLines((current) => [...current, ...texts, ...quote])
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                    <FlaskConical className="h-4 w-4 text-primary" aria-hidden /> Simulador
                </CardTitle>
                <CardDescription>{simulatorLogNotice(retencaoDias)}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {!aiAvailable && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">{aiReason ?? "O serviço de IA está indisponível."}</p>}
                <div className="grid gap-3 sm:grid-cols-2">
                    <OptionTabs<"prospect" | "cliente"> aria-label="Simular como" value={who} onChange={(value) => { setWho(value); reset() }} options={[{ value: "prospect", label: "Contato não identificado" }, { value: "cliente", label: "Cliente cadastrado" }]} />
                    <OptionTabs<"jogadas" | "controle"> aria-label="Grupo" value={grupo} onChange={(value) => { setGrupo(value); reset() }} options={[{ value: "jogadas", label: "Com jogadas" }, { value: "controle", label: "Grupo de controle" }]} />
                </div>
                <AnimatePresence initial={false}>
                    {who === "cliente" && !client && (
                        <motion.div key="picker" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                            <ClientSearchPicker emptyText="Nenhum cliente encontrado" onPick={(picked) => { setClient({ id: picked.id, nome: picked.nomeFantasia || picked.razaoSocial }); reset() }} />
                        </motion.div>
                    )}
                </AnimatePresence>
                {who === "cliente" && client && (
                    <p className="text-sm">
                        Simulando como <strong>{client.nome}</strong>{" "}
                        <button type="button" className="text-xs text-primary underline" onClick={() => setClient(null)}>
                            trocar
                        </button>
                    </p>
                )}
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
                    <div className="flex min-h-[360px] flex-col rounded-lg border bg-wa-panel/40">
                        <ul className="flex-1 space-y-2 overflow-y-auto p-3" aria-label="Conversa simulada" aria-live="polite">
                            {lines.map((line) => (
                                <SimulatorMessage key={line.id} line={line} onOpenQuote={setPreview} />
                            ))}
                            {simulate.isPending && (
                                <motion.li {...bubble} className="flex items-center gap-2 text-xs text-muted-foreground">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> digitando…
                                </motion.li>
                            )}
                        </ul>
                        <div className="flex gap-2 border-t p-2">
                            <Textarea
                                rows={2}
                                aria-label="Mensagem do cliente"
                                placeholder={ended ? "Atendimento passado ao vendedor. Reinicie para simular de novo." : "Escreva como o cliente…"}
                                value={text}
                                disabled={!aiAvailable || ended || (who === "cliente" && !client)}
                                onChange={(event) => setText(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === "Enter" && !event.shiftKey) {
                                        event.preventDefault()
                                        void send()
                                    }
                                }}
                            />
                            <div className="flex flex-col gap-1">
                                <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    aria-label="Simular mensagem de botão ou lista"
                                    title="Simular mensagem de botão ou lista (de outro robô)"
                                    disabled={simulate.isPending || ended || !aiAvailable || (who === "cliente" && !client)}
                                    onClick={() => void send("nao_suportada")}
                                >
                                    <MousePointerClick className="h-4 w-4" aria-hidden />
                                </Button>
                                <Button type="button" size="icon" aria-label="Enviar" disabled={!text.trim() || simulate.isPending || ended || !aiAvailable} onClick={() => void send()}>
                                    <Send className="h-4 w-4" aria-hidden />
                                </Button>
                                <Button type="button" size="icon" variant="outline" aria-label="Reiniciar" onClick={reset}>
                                    <RotateCcw className="h-4 w-4" aria-hidden />
                                </Button>
                            </div>
                        </div>
                    </div>
                    <SimulatorPanel result={result} onOpenQuote={setPreview} />
                </div>
                <SimulatedQuoteDialog quote={preview} onOpenChange={(open) => !open && setPreview(null)} />
            </CardContent>
        </Card>
    )
}
