"use client"

import { AnimatePresence, motion } from "framer-motion"
import { ArrowRightLeft, BookOpen, BotOff, Boxes, ClipboardCheck, Eye, FileText, Receipt, Search, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { listItem } from "@/components/motion/presets"
import { QuoteSummary } from "@/features/funnel/components/quotes/QuoteSummary"
import type { QuotePreviewDto } from "@/features/funnel/types"
import { describeRobotVerdict } from "../../engine/robot-check"
import { INFO_ORIGIN_LABELS, PRICE_TOOL, ROBOT_CHECK_RECORD, QUANTITY_TO_CONFIRM, QUOTE_TOOL, SEGMENT_LABELS, STOCK_TOOL, SUBSTITUTE_TOOL, type Segment } from "../../constants"
import { KNOWLEDGE_TOOL } from "../../knowledge/constants"
import type { ToolRecord } from "../../engine/types"
import type { SimulateResult } from "../../services/simulator-service"
import { JEV_TURN_RECORD } from "../../utils/jev-turn"
import { normalizeQualifiedInfo } from "../../utils/qualification"
import { playLine } from "../../utils/summary"
import { JevDecisionsBlock } from "./JevDecisionsBlock"
import { SimulatorBlock as Block } from "./SimulatorBlock"

const TOOL_LABELS: Record<string, string> = {
    interpretar_mensagem: "Interpretou a mensagem e buscou",
    buscar_produtos: "Buscou no catálogo",
    conferencia_do_crm: "Conferência do CRM",
    [PRICE_TOOL]: "Consultou preços",
    [QUOTE_TOOL]: "Montou a cotação",
    conferencia_de_preco: "Conferência de preço",
    [STOCK_TOOL]: "Consultou o estoque",
    [KNOWLEDGE_TOOL]: "Consultou a base de conhecimento",
    [SUBSTITUTE_TOOL]: "Buscou substitutos",
    conferencia_de_substituto: "Conferência do substituto",
    [ROBOT_CHECK_RECORD]: "Checagem de robô",
}

function ToolList({ records, empty }: { records: ToolRecord[]; empty: string }) {
    if (!records.length) return <p className="text-xs text-muted-foreground">{empty}</p>
    return (
        <ul className="space-y-1.5 text-sm">
            <AnimatePresence initial={false}>
                {records.map((record, index) => (
                    <motion.li key={`${record.ferramenta}-${record.em}-${index}`} variants={listItem} initial="hidden" animate="visible" exit="exit">
                        <span className="text-xs text-muted-foreground">{TOOL_LABELS[record.ferramenta] ?? record.ferramenta}:</span> <strong>{record.entrada}</strong> → {record.resultado.replace(/ \(id [^)]+\)/g, "")}
                    </motion.li>
                ))}
            </AnimatePresence>
        </ul>
    )
}

/** Painel lateral do Simulador: o que o agente registrou e decidiu a cada resposta. */
export function SimulatorPanel({ result, onOpenQuote }: { result: SimulateResult | null; onOpenQuote: (quote: QuotePreviewDto) => void }) {
    if (!result) return <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">Envie uma mensagem para ver o que o agente registra, os produtos considerados, as jogadas e o gatilho.</p>
    const { painel, passagem, cotacao } = result
    // As decisões do JEV aparecem no bloco próprio (estruturadas), não entre as buscas.
    const searches = painel.ferramentas.filter((record) => record.ferramenta !== JEV_TURN_RECORD)
    return (
        <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
                Segmento: <strong>{SEGMENT_LABELS[painel.segmento as Segment] ?? painel.segmento}</strong> · {painel.grupo === "controle" ? "grupo de controle" : "com jogadas"}
                {painel.perfilIndisponivel && " · histórico de compras indisponível"}
            </p>
            <AnimatePresence initial={false}>
                {painel.robo?.ignorada && (
                    <Block key="robot" icon={BotOff} title="Não respondeu: remetente automático">
                        <p className="text-sm">{describeRobotVerdict(painel.robo)}</p>
                        <p className="text-xs text-muted-foreground">Nada abriria nem seria consumido; a conversa ficaria como estava.</p>
                    </Block>
                )}
                <Block key="qualif" icon={ClipboardCheck} title="Informações qualificadas">
                    {painel.qualificadas.length ? (
                        <ul className="space-y-1 text-sm">
                            {painel.qualificadas.map((item) => normalizeQualifiedInfo(item)).map((info) => (
                                <li key={info.informacao}>
                                    {info.informacao}: <strong>{info.valor}</strong>
                                    {!info.confirmada && " · a confirmar"} <span className="text-xs text-muted-foreground">({INFO_ORIGIN_LABELS[info.origem]})</span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-xs text-muted-foreground">Nenhuma ainda.</p>
                    )}
                </Block>
                <Block key="products" icon={Boxes} title="Produtos considerados">
                    {painel.considerados.length ? (
                        <ul className="space-y-1 text-sm">
                            {painel.considerados.map((product) => (
                                <li key={product.id}>
                                    {product.nome}
                                    {product.familia && <span className="text-xs text-muted-foreground"> · {product.familia}</span>}
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-xs text-muted-foreground">Nenhum nesta resposta.</p>
                    )}
                </Block>
                <Block key="tools" icon={Search} title="Buscas e consultas">
                    <ToolList records={searches} empty="Nenhuma busca nesta resposta." />
                </Block>
                {painel.documentos && painel.documentos.length > 0 && (
                    <Block key="docs" icon={BookOpen} title="Documentos consultados">
                        <ul className="space-y-1 text-sm">
                            {painel.documentos.map((nome) => (
                                <li key={nome}>{nome}</li>
                            ))}
                        </ul>
                    </Block>
                )}
                {painel.jev && <JevDecisionsBlock key="jev" jev={painel.jev} />}
                <Block key="plays" icon={Sparkles} title="Jogadas">
                    {painel.jogadas.length ? <ul className="space-y-1 text-sm">{painel.jogadas.map((play) => <li key={play.jogada}>{playLine(play)}</li>)}</ul> : <p className="text-xs text-muted-foreground">Nenhuma identificada.</p>}
                </Block>
                {cotacao && (
                    <Block key="quote" icon={Receipt} title="Cotação que seria enviada">
                        <p className="text-xs text-muted-foreground">
                            {cotacao.itens.length} {cotacao.itens.length === 1 ? "item" : "itens"}
                            {cotacao.documento.validade && ` · ${cotacao.documento.validade}`}
                        </p>
                        <div className="flex items-end justify-between gap-2">
                            <QuoteSummary total={cotacao.total} economia={cotacao.economia} credit={null} />
                            <Button type="button" size="sm" variant="outline" onClick={() => onOpenQuote(cotacao.documento)}>
                                <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Ver cotação
                            </Button>
                        </div>
                    </Block>
                )}
                {painel.gatilho && (
                    <Block key="trigger" icon={ArrowRightLeft} title="Gatilho">
                        <p className="text-sm font-medium">{painel.gatilho}</p>
                    </Block>
                )}
                {passagem && (
                    <Block key="handoff" icon={FileText} title={`Passagem simulada → ${passagem.destino}`}>
                        <p className="text-sm italic">“{passagem.mensagem}”</p>
                        <pre className="whitespace-pre-wrap rounded bg-muted/50 p-2 font-sans text-xs">{passagem.resumo}</pre>
                        {passagem.cotacao && (
                            <div className="text-sm">
                                <p className="text-xs font-medium text-muted-foreground">Cotação que seria criada</p>
                                <ul>
                                    {passagem.cotacao.map((item) => (
                                        <li key={item.nome}>
                                            {item.nome} × {item.quantidade}
                                            {item.aConfirmar && <span className="text-xs text-muted-foreground"> ({QUANTITY_TO_CONFIRM})</span>}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </Block>
                )}
            </AnimatePresence>
        </div>
    )
}
