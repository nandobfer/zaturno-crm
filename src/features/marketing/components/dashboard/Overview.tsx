"use client"
import { useState } from "react"
import { Card } from "@/components/zaturno/card"
import { IndicatorCard } from "@/features/dashboard/components/IndicatorCard"
import { BarsChart } from "@/features/dashboard/components/charts/BarsChart"
import { indicator } from "@/features/dashboard/utils/trend"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { guideTarget } from "@/features/guides/catalog/targets"
import { indicators } from "../../dashboard/schemas"
import type { Report } from "../../dashboard/query"
import type { Change } from "../../hooks/useDashboard"
const hints = {
    leads: "Oportunidades distintas criadas",
    qualificados: "Entrada nas colunas escolhidas",
    demonstracoes: "Compromissos visíveis e vigentes",
    vendas: "Venda vigente com cotação aceita",
    receita: "Valor aceito por moeda",
    conversao: "Vendas ÷ leads",
    desconhecida: "Origem desconhecida ÷ leads",
    semAtendimento: "Abertos sem resposta do CRM",
}
export const money = (values?: Record<string, number> | null) =>
    (values &&
        Object.entries(values)
            .map(([k, n]) => `${k} ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`)
            .join(" · ")) ||
    "Sem valores disponíveis"
export function Overview({ data, change, slug }: { data: Report; change: Change; slug: string }) {
    const { totais: t, anterior, coverage } = data,
        { can } = usePermissions()
    const missing = !coverage.qualificados || !coverage.demonstracoes || data.revisar
    return (
        <div className="space-y-4" {...guideTarget("marketing.painel.indicadores")}>
            {data.parcial && (
                <p role="status">
                    Cobertura parcial de Marketing: o período inclui datas anteriores à ativação ou fora do prazo da jornada. As vendas do CRM continuam na
                    comparação.
                </p>
            )}
            {missing && (
                <p className="rounded-md border p-3 text-sm">
                    Qualificação e demonstrações dependem de eventos ativos e acesso aos respectivos registros.{" "}
                    {can("marketing.configure") && (
                        <a className="underline" href={`/${slug}/configuracoes/marketing/conversoes`}>
                            Revisar eventos
                        </a>
                    )}
                </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {(Object.keys(indicators) as (keyof typeof indicators)[]).map((k) => {
                    if (k === "receita")
                        return coverage.valores ? (
                            <button key={k} className="rounded-lg border bg-card p-3 text-left shadow-sm" onClick={() => change({ indicador: k })}>
                                <span className="text-xs">Receita · {hints[k]}</span>
                                <strong className="block text-lg">{money(t.receita)}</strong>
                                {t.receitaParcial && "Cobertura parcial"}
                            </button>
                        ) : null
                    const value = t[k]
                    const unconfigured = (k === "qualificados" && !coverage.qualificados) ||
                        (k === "demonstracoes" && !coverage.demonstracoesConfiguradas)
                    return (
                        <button key={k} className="text-left" disabled={value === null} onClick={() => change({ indicador: k })}>
                            <IndicatorCard
                                title={indicators[k]}
                                value={value === null ? null : indicator(value, k === "leads" ? anterior?.leads : undefined)}
                                format={k === "desconhecida" || k === "conversao" ? "percent" : "number"}
                                hint={unconfigured ? "Não configurado" : value === null ? "Indisponível neste recorte" : hints[k]}
                                variation={k === "leads" && !!anterior}
                            />
                        </button>
                    )
                })}
            </div>
            {data.evolucao.length > 0 && (
                <Card title="Evolução por entrada" description="Leads e vendas por dia de entrada, comparados na mesma coorte.">
                    <BarsChart
                        label="Resultados por dia"
                        data={data.evolucao.map((d) => ({
                            id: d.dia,
                            label: d.dia.split("-").reverse().join("/"),
                            values: { leads: d.leads, vendas: d.vendas },
                        }))}
                        series={[
                            { key: "leads", label: "Leads" },
                            { key: "vendas", label: "Vendas" },
                        ]}
                    />
                </Card>
            )}
            <Comparison rows={data.origens} change={change} field="origem" values={coverage.valores} />
            <Comparison rows={data.campanhas} change={change} field="campanha" values={coverage.valores} />
            <Card title="Cobertura dos dados">
                <p className="text-sm">
                    {data.origens.find((r) => r.id === "restrita")?.leads ?? 0} com origem restrita. Origem desconhecida não significa orgânica.{" "}
                    {t.semVisibilidade} sem visibilidade suficiente do atendimento. Só comparamos entradas até o mesmo horário.
                    Os demais resultados tiveram tempos diferentes para se concretizar.
                </p>
            </Card>
        </div>
    )
}
function Comparison({ rows, change, field, values }: { rows: Report["origens"]; change: Change; field: "origem" | "campanha"; values: boolean }) {
    const [sort, set] = useState("leads"),
        [page, go] = useState(0)
    const currencies = Array.from(new Set(rows.flatMap((r) => Object.keys(r.receita ?? {}))))
    const score = (r: (typeof rows)[number]) =>
        sort === "leads" ? r.leads : sort === "vendas" ? r.vendas : sort === "conversao" ? (r.conversao ?? -1) : (r.receita?.[sort] ?? -1)
    const ordered = [...rows].sort((a, b) => score(b) - score(a))
    const title = field === "origem" ? "Origens" : "Campanhas publicitárias"
    return (
        <Card title={title}>
            <div className="overflow-auto text-sm">
                {rows.length ? (
                    <>
                        <label>
                            Ordenar por{" "}
                            <select
                                className="bg-background p-2"
                                value={sort}
                                onChange={(e) => {
                                    set(e.target.value)
                                    go(0)
                                }}
                            >
                                <option value="leads">Volume</option>
                                <option value="vendas">Vendas</option>
                                <option value="conversao">Conversão</option>
                                {currencies.map((c) => (
                                    <option key={c} value={c}>
                                        Receita em {c}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <table className="w-full whitespace-nowrap text-right [&_td]:p-2 [&_th]:p-2">
                            <thead>
                                <tr>
                                    <th className="text-left">{title}</th>
                                    <th>Leads</th>
                                    <th>Qualificados</th>
                                    <th>Demonstrações</th>
                                    <th>Vendas</th>
                                    {values && <th>Receita</th>}
                                    <th>Conversão</th>
                                    <th>Origem desconhecida</th>
                                    <th>Sem atendimento</th>
                                </tr>
                            </thead>
                            <tbody>
                                {ordered.slice(page * 25, page * 25 + 25).map((r) => (
                                    <tr key={r.id} className="border-t">
                                        <td className="text-left">
                                            <button className="underline" onClick={() => change({ [field]: r.id, indicador: "leads" })}>
                                                {r.nome}
                                            </button>
                                        </td>
                                        <td>{r.leads}</td>
                                        <td>{r.qualificados ?? "—"}</td>
                                        <td>{r.demonstracoes ?? "—"}</td>
                                        <td>{r.vendas}</td>
                                        {values && <td>{money(r.receita)}</td>}
                                        <td>{r.conversao?.toFixed(1)}%</td>
                                        <td>{r.desconhecida?.toFixed(1)}%</td>
                                        <td>{r.semAtendimento ?? "—"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {page > 0 && <button onClick={() => go(page - 1)}>Anterior</button>}{" "}
                        {(page + 1) * 25 < rows.length && <button onClick={() => go(page + 1)}>Próxima</button>}
                    </>
                ) : (
                    <p>Sem resultados. Amplie o período ou limpe os filtros.</p>
                )}
            </div>
        </Card>
    )
}
