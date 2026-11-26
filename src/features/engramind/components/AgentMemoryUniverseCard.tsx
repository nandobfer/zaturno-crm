"use client"

import { useId, useMemo } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Bot, Network } from "lucide-react"
import { AgentUniverse, NETWORK_CANVAS_COMPACT_CLASS, NETWORK_FILL_BLOCK_PROPS, useEngramindNetwork, type PartialMessages } from "@engramind/client/react"
import { Card } from "@/components/zaturno/card"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { fadeUp } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { AGENT_SLUG, ASSISTANT_AGENT_SLUG, GARIMPEIRO_AGENT_SLUG, type EngramindAgentKind } from "../constants"
import type { AgentMemoryScopeRef } from "../display/agent-memory-scope"
import { useScopeLabels, ZaturnoEngramindProvider } from "./ZaturnoEngramindProvider"

export interface AgentMemoryUniverseCardProps {
    scopeRef: AgentMemoryScopeRef
    agent: EngramindAgentKind
    title?: string
    description?: string
    /**
     * `card`: cartão do DS que ocupa a altura visível da área que rola (configurações). `section`: bloco compacto da
     * ficha e do painel do Atendimento (altura fixa da lib, mínimo de 320 px). `bare`: só o universo compacto, dentro
     * de um cartão que já tem título (memórias do assistente, com o seletor de escopo).
     */
    variant?: "card" | "section" | "bare"
    /** "Nova memória" (os canais aceitos são decididos no servidor). */
    allowCreate?: boolean
    /** Sem permissão de escrita: as ações do card da memória ficam desabilitadas (o servidor também recusa). */
    readOnly?: boolean
    /** O bloco só aparece quando o escopo tem memórias ativas (ficha do cliente). */
    hideWhenEmpty?: boolean
    /** Textos da lib (estado vazio). */
    messages?: PartialMessages
    className?: string
}

const agentSlugOf = (agent: EngramindAgentKind) => (agent === "assistente" ? ASSISTANT_AGENT_SLUG : agent === "garimpeiro" ? GARIMPEIRO_AGENT_SLUG : AGENT_SLUG)

/** Memórias ativas (e fixadas) dos canais do escopo, pelo mesmo cache do universo. */
function useActiveCount(labels: ReadonlyMap<string, unknown>) {
    const network = useEngramindNetwork()
    const count = useMemo(() => network.memories.filter((memory) => memory.status !== "archived" && labels.has(memory.channel)).length, [network.memories, labels])
    return { count, loaded: !network.isLoading && network.memoriesProgress.done && !network.error }
}

function CountLabel({ count }: { count: number }) {
    return (
        <span className="text-caption text-subtle" data-testid="agent-memory-count">
            <AnimatedNumber value={count} /> {count === 1 ? "ativa" : "ativas"}
        </span>
    )
}

function Body({ agent, title, description, variant = "card", allowCreate = false, readOnly = false, hideWhenEmpty = false, className }: AgentMemoryUniverseCardProps) {
    const titleId = useId()
    const { labels, ready } = useScopeLabels()
    const { count, loaded } = useActiveCount(labels)
    // Só os canais do escopo (o servidor já filtra; aqui é a segunda trava). Função estável: a lib memoriza por ela.
    const includeChannel = useMemo(() => (slug: string) => labels.has(slug), [labels])
    const universe = (
        <AgentUniverse
            agent={agentSlugOf(agent)}
            allowCreate={allowCreate && !readOnly}
            readOnly={readOnly}
            includeChannel={ready ? includeChannel : null}
            fill={variant === "card" ? "viewport" : false}
            className={variant === "card" ? undefined : NETWORK_CANVAS_COMPACT_CLASS}
        />
    )
    if (variant === "bare") {
        return (
            <div className={cn("space-y-2", className)} data-testid="agent-memory-universe" data-agent={agentSlugOf(agent)}>
                {loaded && <CountLabel count={count} />}
                {universe}
            </div>
        )
    }
    if (variant === "card") {
        return (
            <Card {...NETWORK_FILL_BLOCK_PROPS} icon={<Network />} title={title} description={description} actions={loaded ? <CountLabel count={count} /> : null} className={className} data-testid="agent-memory-universe" data-agent={agentSlugOf(agent)}>
                {universe}
            </Card>
        )
    }
    const visible = !hideWhenEmpty || (loaded && count > 0)
    return (
        <AnimatePresence initial={false}>
            {visible && (
                <motion.section key="agent-memories" aria-labelledby={titleId} variants={fadeUp} initial="hidden" animate="visible" exit="exit" className={cn("space-y-2", className)} data-section="agent-memories" data-testid="agent-memory-universe" data-agent={agentSlugOf(agent)}>
                    <h3 id={titleId} className="flex items-center gap-2 text-sm font-semibold">
                        <Bot className="h-4 w-4 text-primary" aria-hidden /> {title}
                        {loaded && count > 0 && <CountLabel count={count} />}
                    </h3>
                    <p className="text-xs text-muted-foreground">{description}</p>
                    {universe}
                </motion.section>
            )}
        </AnimatePresence>
    )
}

/**
 * Card único das memórias de um agente no CRM (ZC-36): o universo do agente (`AgentUniverse` da lib) restrito aos
 * canais do escopo, com título, contagem de ativas, estado vazio e as ações conforme a permissão. Usado nas
 * memórias globais e da empresa do Agente Vendedor, nas do Assistente, na ficha do cliente e no Atendimento.
 */
export function AgentMemoryUniverseCard(props: AgentMemoryUniverseCardProps) {
    // Com `hideWhenEmpty`, o bloco fica escondido até saber se há memórias: o provider monta e consulta mesmo assim.
    return (
        <ZaturnoEngramindProvider scopeRef={props.scopeRef} messages={props.messages}>
            <Body {...props} />
        </ZaturnoEngramindProvider>
    )
}
