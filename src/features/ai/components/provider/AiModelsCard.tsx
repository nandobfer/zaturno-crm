"use client"

import { useMemo, useRef, useState } from "react"
import Fuse from "fuse.js"
import { motion, useReducedMotion } from "framer-motion"
import { useVirtualizer } from "@tanstack/react-virtual"
import { Cpu, RefreshCw } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Search } from "@/components/zaturno/search"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { cardMotion } from "@/features/integrations/components/detail/draft"
import { apiErrorMessage } from "@/lib/api"
import type { AiModelDto, AiProviderId } from "@/lib/ai/providers"
import { useAiModels, useRefreshAiModels } from "../../hooks/useAi"

const ROW_HEIGHT = 52

/** Modelos disponíveis no provedor (somente leitura, com busca). Lista longa: virtualizada. */
export function AiModelsCard({ provider, dirty }: { provider: AiProviderId; dirty: boolean }) {
    const reducedMotion = useReducedMotion()
    const models = useAiModels(dirty ? null : provider)
    const refresh = useRefreshAiModels(provider)
    const [refreshing, setRefreshing] = useState(false)
    const [term, setTerm] = useState("")
    const fuse = useMemo(() => new Fuse(models.data ?? [], { keys: ["name", "id", "group"], threshold: 0.35, ignoreLocation: true }), [models.data])
    const visible = term.trim() ? fuse.search(term.trim()).map((result) => result.item) : (models.data ?? [])
    const scrollRef = useRef<HTMLDivElement>(null)
    // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual (padrão das listas do projeto)
    const virtualizer = useVirtualizer({ count: visible.length, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_HEIGHT, overscan: 8 })
    const busy = refreshing || models.isFetching

    const onRefresh = async () => {
        setRefreshing(true)
        await refresh()
        setRefreshing(false)
    }

    return (
        <motion.div {...cardMotion}>
            <Card
                icon={<Cpu />}
                title={`Modelos disponíveis${models.data ? ` (${models.data.length})` : ""}`}
                description="Os modelos são escolhidos em cada uso de IA (abas da página Inteligência artificial)."
                actions={
                    <Button size="sm" onClick={() => void onRefresh()} disabled={dirty || busy}>
                        <motion.span
                            className="inline-flex"
                            animate={{ rotate: busy && !reducedMotion ? 360 : 0 }}
                            transition={busy && !reducedMotion ? { repeat: Infinity, duration: 0.9, ease: "linear" } : { duration: 0 }}
                        >
                            <RefreshCw className="size-4" aria-hidden />
                        </motion.span>
                        Atualizar
                    </Button>
                }
            >
                <div className="space-y-3">
                    {dirty ? (
                        <p className="text-sm text-muted-foreground">Salve as alterações para listar os modelos com a nova configuração.</p>
                    ) : models.isLoading ? (
                        <div className="space-y-2" role="status" aria-label="Carregando modelos">
                            <Skeleton shape="rect" height="2.5rem" />
                            <Skeleton shape="rect" height="2.5rem" />
                        </div>
                    ) : models.isError ? (
                        <ErrorState title="Não foi possível listar os modelos" description={apiErrorMessage(models.error, "Confira a configuração e teste a conexão.")} onRetry={() => void models.refetch()} />
                    ) : (models.data ?? []).length === 0 ? (
                        <EmptyState icon={Cpu} title="Nenhum modelo disponível" description="Configure o provedor ou habilite modelos no serviço." />
                    ) : (
                        <>
                            <Search label="Buscar modelo" value={term} onValueChange={setTerm} placeholder="Buscar modelo" />
                            <div ref={scrollRef} className="max-h-[480px] overflow-y-auto rounded-md border" role="list" aria-label="Modelos">
                                {visible.length === 0 ? (
                                    <p className="p-4 text-center text-sm text-muted-foreground">Nenhum modelo encontrado</p>
                                ) : (
                                    <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
                                        {virtualizer.getVirtualItems().map((item) => {
                                            const model = visible[item.index]
                                            return model ? <ModelRow key={model.id} model={model} top={item.start} /> : null
                                        })}
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </Card>
        </motion.div>
    )
}

function ModelRow({ model, top }: { model: AiModelDto; top: number }) {
    return (
        <div
            role="listitem"
            className="absolute left-0 flex w-full items-center gap-3 border-b px-3 last:border-b-0"
            style={{ height: ROW_HEIGHT, transform: `translateY(${top}px)` }}
        >
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{model.name}</span>
                <span className="block truncate font-mono text-[11px] text-muted-foreground">{model.id}</span>
            </span>
            {model.group && <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">{model.group}</span>}
            {model.variants.length > 0 && <span className="hidden shrink-0 text-[11px] text-muted-foreground md:inline">{model.variants.join(" · ")}</span>}
            {model.contextWindow && <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{Math.round(model.contextWindow / 1000)}k</span>}
        </div>
    )
}
