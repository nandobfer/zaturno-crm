"use client"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { Tabs } from "@/components/zaturno/tabs"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { guideTarget } from "@/features/guides/catalog/targets"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useMarketingRealtime } from "../../hooks/useMarketing"
import { usePanelFilters, useReport, type Values, type Change } from "../../hooks/useDashboard"
import { marketingTabs, periods } from "../../dashboard/schemas"
import { FACT_LABELS, DELIVERY_STATUS_LABELS } from "../../conversions/constants"
import { Overview } from "./Overview"
import { Details, Weekly } from "./Details"
import type { Report } from "../../dashboard/query"
const ids = marketingTabs.map((t) => t.id)
export const modes = { simulacao: "Simulação local", validacao_externa: "Validação externa", transmissao: "Transmissão real" }
const labels = {
    etapa: "Etapa comercial",
    origem: "Origem",
    campanha: "Campanha publicitária",
    plataforma: "Plataforma",
    canal: "Canal",
    destino: "Conta ou vínculo",
    regional: "Regional",
    filial: "Filial",
    responsavel: "Responsável",
    evento: "Evento",
    modo: "Modo",
    situacao: "Situação",
    motivo: "Motivo",
    recuperavel: "Recuperação",
}
export function Panel({ slug }: { slug: string }) {
    const { active, go } = useTabRoute(`/${slug}/marketing`, ids, { keepQuery: true })
    const [f, set, reset] = usePanelFilters()
    useMarketingRealtime()
    const change: Change = (next) => set((prev) => ({ ...prev, page: "1", ...next }))
    return (
        <Tabs
            label="Marketing"
            listGuide="marketing.painel.abas"
            value={active ?? ""}
            onValueChange={(id) => {
                go(id)
            }}
            items={marketingTabs.map(({ id, label }) => ({
                value: id,
                label,
                content: active === id ? <Body f={f} change={change} reset={reset} slug={slug} tab={id} /> : null,
            }))}
        />
    )
}
export function Failure({ error, retry }: { error: unknown; retry: () => void }) {
    return (
        <ErrorState
            title="Não foi possível consultar o Marketing"
            description={apiErrorMessage(error, "Confira os filtros e tente novamente.")}
            onRetry={retry}
        />
    )
}
export function Loading() {
    return <Skeleton shape="rect" height="14rem" />
}
function Body({ slug, f, change, reset, tab }: { slug: string; f: Values; change: Change; reset: () => void; tab: string }) {
    const { can } = usePermissions(),
        diagnosis = tab === "diagnostico",
        weekly = tab === "reconciliacao"
    const effective = diagnosis ? { ...f, indicador: "" } : { ...f, evento: "", situacao: "", motivo: "", recuperavel: "", modo: f.modo }
    const report = useReport(diagnosis ? "diagnostics" : f.indicador ? "dashboard/leads" : "dashboard", effective, !weekly)
    const data = report.data
    if (weekly) return <Weekly f={f} change={change} reset={reset} />
    const invalid = f.periodo === "personalizado" && (!f.inicio || !f.fim || f.inicio > f.fim)
    return (
        <div className="space-y-5 pt-4">
            <Filters f={f} change={change} reset={reset} diagnosis={diagnosis} data={data} />
            {invalid ? (
                <p role="status">Escolha a data inicial e a final, nessa ordem.</p>
            ) : report.isError ? (
                <>
                    <Failure error={report.error} retry={report.refetch} />
                    {can("marketing.configure") && (
                        <a className="underline" href={`/${slug}/configuracoes/marketing`}>
                            Ver configuração de Marketing
                        </a>
                    )}
                </>
            ) : !data ? (
                <Loading />
            ) : (
                <>
                    <p className="text-sm text-muted-foreground">
                        Entrada: {data.inicio ?? "desde o início"} a {data.fim} · Resultados até{" "}
                        {new Date(data.corte).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (Brasília) · {data.totais.leads} oportunidades.
                    </p>
                    {diagnosis || f.indicador ? (
                        <Details data={data} change={change} f={f} diagnosis={diagnosis} slug={slug} />
                    ) : (
                        <Overview data={data} change={change} slug={slug} />
                    )}
                </>
            )}
        </div>
    )
}
function Filters({ f, change, reset, diagnosis, data }: { f: Values; change: Change; reset: () => void; diagnosis: boolean; data?: Report }) {
    const fixed: Record<string, Record<string, string>> = {
        etapa: Object.fromEntries(Object.values(FACT_LABELS).map((name) => [name, name])),
        periodo: periods,
        criterio: { primeira: "Primeira conhecida", ultima: "Última conhecida" },
        modo: modes,
        situacao: DELIVERY_STATUS_LABELS,
        recuperavel: { sim: "Pode reprocessar" },
    }
    const keys = { periodo: "Período", criterio: "Critério de origem", ...labels }
    const style = "block w-full rounded-md border bg-background p-2 text-sm"
    return (
        <div className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4" {...guideTarget("marketing.painel.filtros")}>
            {(Object.keys(keys) as (keyof typeof keys)[])
                .filter((k) => diagnosis || !["situacao", "evento", "motivo", "recuperavel"].includes(k))
                .map((k) => {
                    const options = fixed[k]
                        ? Object.entries(fixed[k]).map(([id, label]) => ({ id, label }))
                        : ((data?.options as Record<string, { id: string; label: string }[]> | undefined)?.[k] ?? [])
                    return (
                        <label className="min-w-0 space-y-1 text-xs font-medium" key={k}>
                            {keys[k]}
                            <select
                                className={style}
                                value={f[k]}
                                onChange={(e) => change({ [k]: e.target.value, ...(k === "periodo" ? { inicio: "", fim: "" } : {}) })}
                            >
                                {!["periodo", "criterio"].includes(k) && <option value="">Todos</option>}
                                {f[k] && !options.some((o) => o.id === f[k]) && <option value={f[k]}>Seleção indisponível</option>}
                                {options.map((o) => (
                                    <option key={o.id} value={o.id}>
                                        {o.label}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )
                })}
            {f.periodo === "personalizado" &&
                (["inicio", "fim"] as const).map((k) => (
                    <label key={k} className="text-xs">
                        {k === "inicio" ? "De" : "Até"}
                        <input type="date" className={style} value={f[k]} onChange={(e) => change({ [k]: e.target.value })} />
                    </label>
                ))}
            <Button appearance="subtle" className="self-end" onClick={reset}>
                Limpar filtros
            </Button>
        </div>
    )
}
