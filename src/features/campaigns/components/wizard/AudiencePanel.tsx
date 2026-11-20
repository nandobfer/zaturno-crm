"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { AlertTriangle, ChevronDown, Loader2, Users } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { cn } from "@/lib/utils"
import { EXCLUSION_ORDER, type AppliedFilterKey, type ExclusionReason } from "../../utils/audience"
import type { FilterTextOptions } from "../../utils/segment-filters"
import type { SegmentInput } from "../../schemas"
import type { AudiencePreviewDto } from "../../types"
import { IndicatedPanel } from "@/features/garimpeiro/components/campaign/IndicatedPanel"
import { AppliedFilters } from "./audience/AppliedFilters"
import { SituationBreakdown } from "./audience/SituationBreakdown"

export const EXCLUSION_LABEL: Record<ExclusionReason, string> = {
    foraFiliais: "Fora das filiais escolhidas",
    foraLista: "Fora da lista importada",
    foraFiltros: "Fora dos filtros",
    semWhatsapp: "Sem WhatsApp válido",
    optOut: "Pediram para não receber (opt-out)",
    tiradosMao: "Tirados à mão",
}

interface AudiencePanelProps {
    data: AudiencePreviewDto | undefined
    loading: boolean
    fetching: boolean
    error: boolean
    onRetry?: () => void
    /** Selo junto ao título: público pronto aplicado, "Personalizado" ou "Toda a base" (#197). */
    badge?: string
    /** O selo é de um público pronto (destacado na cor da empresa). */
    badgeReady?: boolean
    /** Filtros do segmento (bloco "Filtros aplicados"). */
    filtros?: SegmentInput["filtros"]
    /** Remove um filtro pelo X (ausente em somente leitura). */
    onRemoveFilter?: (key: AppliedFilterKey) => void
    names?: FilterTextOptions
    /** Abre "Clientes do público" (#197). */
    onOpenClients?: () => void
    /** Passar o mouse/foco no botão já começa a carregar a lista. */
    onWarmClients?: () => void
    /** Público restrito a uma lista importada: mostra o degrau "Fora da lista importada". */
    hasList?: boolean
    /** A campanha tem oferta ou produtos (indicados do Agente Garimpeiro). */
    hasProducts?: boolean
}

/** Linhas da régua em funil: base → exclusões (na ordem) → público. "Fora da lista" só com lista importada; "Tirados à mão" só quando houver. */
export function audienceFunnel(data: Pick<AudiencePreviewDto, "clientes" | "exclusoes">, hasList = false) {
    const value = (reason: ExclusionReason) => data.exclusoes[reason] ?? 0
    const order = EXCLUSION_ORDER.filter((reason) => (reason !== "foraLista" || hasList || value(reason) > 0) && (reason !== "tiradosMao" || value(reason) > 0))
    const base = data.clientes + EXCLUSION_ORDER.reduce((sum, reason) => sum + value(reason), 0)
    return { base, rows: order.map((reason) => ({ reason, label: EXCLUSION_LABEL[reason], value: value(reason) })) }
}

function Bar({ value, base, tone }: { value: number; base: number; tone: "base" | "out" | "in" }) {
    const ratio = base > 0 ? value / base : 0
    return (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <motion.div
                className={cn("h-full rounded-full", tone === "in" ? "bg-primary" : tone === "base" ? "bg-foreground/30" : "bg-warning-bold")}
                initial={false}
                animate={{ scaleX: ratio }}
                style={{ originX: 0 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
            />
        </div>
    )
}

/** Público em tempo real (FR-052, #197): números, selo, por situação, filtros aplicados e a régua recolhida. */
export function AudiencePanel({ data, loading, fetching, error, onRetry, badge, badgeReady = false, filtros, onRemoveFilter, names, onOpenClients, onWarmClients, hasList, hasProducts = false }: AudiencePanelProps) {
    const reduce = useReducedMotion()
    return (
        <section aria-label="Público estimado" className="space-y-4 rounded-md border bg-card p-6 shadow-sm">
            <div className="flex items-center justify-between gap-2">
                <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold">
                    <Users className="h-4 w-4 shrink-0 text-primary" aria-hidden /> Público estimado
                    {fetching && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" aria-label="Atualizando…" />}
                </h2>
                <AnimatePresence mode="wait" initial={false}>
                    {badge && (
                        <motion.span
                            key={badge}
                            initial={reduce ? false : { opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={reduce ? undefined : { opacity: 0, scale: 0.9 }}
                            transition={{ duration: 0.15 }}
                            className={cn("max-w-[50%] truncate rounded-md px-2 py-1 text-xs font-semibold", badgeReady ? "bg-primary/10 text-primary" : "bg-muted text-foreground")}
                        >
                            {badge}
                        </motion.span>
                    )}
                </AnimatePresence>
            </div>
            {loading ? (
                <div className="space-y-3" aria-busy="true">
                    <Skeleton shape="rect" className="h-20" />
                    <Skeleton shape="rect" className="h-32" />
                </div>
            ) : error || !data ? (
                <div className="space-y-2 rounded-md border border-destructive/30 p-3 text-sm text-destructive" role="alert">
                    <p>Não foi possível calcular o público agora.</p>
                    {onRetry && (
                        <Button size="sm" onClick={onRetry}>
                            Tentar novamente
                        </Button>
                    )}
                </div>
            ) : (
                <>
                    <AudienceBody data={data} filtros={filtros} onRemoveFilter={onRemoveFilter} names={names} onOpenClients={onOpenClients} onWarmClients={onWarmClients} hasList={hasList} />
                    {data.garimpeiro && <IndicatedPanel data={data.garimpeiro} hasProducts={hasProducts} />}
                </>
            )}
        </section>
    )
}

function AudienceBody({ data, filtros, onRemoveFilter, names, onOpenClients, onWarmClients, hasList }: Pick<AudiencePanelProps, "filtros" | "onRemoveFilter" | "names" | "onOpenClients" | "onWarmClients" | "hasList"> & { data: AudiencePreviewDto }) {
    const [funnelOpen, setFunnelOpen] = useState(false)
    const reduce = useReducedMotion()
    const ignored = [data.regrasCompraIgnoradas && "Filtro de compra de produtos ignorado", data.periodoCompraIgnorado && "“Comprou entre” ignorado", data.cotacaoCompraIgnorada && "Cotação não fechada: a saída de quem comprou depois da cotação foi ignorada"].filter(Boolean)
    return (
        <>
            <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border bg-primary/5 p-3">
                    <AnimatedNumber value={data.contatos} className="block font-mono text-2xl font-semibold tabular-nums text-primary" />
                    <span className="text-xs text-muted-foreground">contatos com WhatsApp</span>
                </div>
                <div className="rounded-md border p-3">
                    <AnimatedNumber value={data.clientes} className="block font-mono text-2xl font-semibold tabular-nums" />
                    <span className="text-xs text-muted-foreground">clientes</span>
                </div>
            </div>
            {onOpenClients && (
                <Button size="sm" fullWidth iconBefore="list-checks" onClick={onOpenClients} onPointerEnter={onWarmClients} onFocus={onWarmClients} disabled={data.clientes === 0 && !data.exclusoes.tiradosMao}>
                    Ver os {data.clientes.toLocaleString("pt-BR")} clientes
                </Button>
            )}
            <AnimatePresence initial={false}>
                {ignored.length > 0 && (
                    <motion.p key="ignorados" initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="flex items-start gap-1.5 overflow-hidden text-xs text-warning" role="status">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                        {ignored.join(" e ")}: {data.historicoCompras?.motivo ?? "configure o histórico de compras em Fontes de dados."}
                    </motion.p>
                )}
            </AnimatePresence>
            {data.porSituacao && <SituationBreakdown data={data.porSituacao} />}
            {filtros && <AppliedFilters filtros={filtros} porFiltro={data.porFiltro} onRemove={onRemoveFilter} names={names} />}
            <div className="space-y-2.5">
                <button type="button" aria-expanded={funnelOpen} onClick={() => setFunnelOpen((open) => !open)} className="flex w-full items-center justify-between gap-2 text-sm font-semibold">
                    Régua de exclusão
                    <motion.span animate={{ rotate: funnelOpen ? 180 : 0 }} transition={{ duration: reduce ? 0 : 0.2 }} aria-hidden>
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    </motion.span>
                </button>
                <AnimatePresence initial={false}>
                    {funnelOpen && (
                        <motion.div key="regua" initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                            <ExclusionFunnel data={data} hasList={hasList} />
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
            {data.contatos === 0 && (
                <p className="flex items-center gap-1.5 text-xs text-warning">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> O público está vazio: ajuste o segmento para poder submeter.
                </p>
            )}
        </>
    )
}

function ExclusionFunnel({ data, hasList }: { data: AudiencePreviewDto; hasList?: boolean }) {
    const { base, rows } = audienceFunnel(data, hasList)
    return (
        <div className="space-y-2">
            <ol aria-label="Régua de exclusão" className="space-y-2.5 text-sm">
                <li className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                        <span>Base de clientes</span>
                        <AnimatedNumber value={base} className="font-mono tabular-nums" />
                    </div>
                    <Bar value={base} base={base} tone="base" />
                </li>
                {rows.map((row) => (
                    <li key={row.reason} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-muted-foreground">− {row.label}</span>
                            <AnimatedNumber value={row.value} className="font-mono tabular-nums text-muted-foreground" />
                        </div>
                        <Bar value={row.value} base={base} tone="out" />
                    </li>
                ))}
                <li className="space-y-1 border-t pt-2.5">
                    <div className="flex items-center justify-between gap-2 font-semibold">
                        <span>= Público</span>
                        <AnimatedNumber value={data.clientes} className="font-mono tabular-nums text-primary" />
                    </div>
                    <Bar value={data.clientes} base={base} tone="in" />
                </li>
            </ol>
            <p className="text-[11px] text-muted-foreground">Cada cliente é contado só no primeiro motivo, nesta ordem.</p>
        </div>
    )
}
