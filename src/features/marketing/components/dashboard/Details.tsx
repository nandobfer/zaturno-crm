"use client"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useState } from "react"
import { SearchX } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Modal } from "@/components/zaturno/modal"
import { guideTarget } from "@/features/guides/catalog/targets"
import { useReport, type Change, type Values } from "../../hooks/useDashboard"
import { indicators } from "../../dashboard/schemas"
import { DELIVERY_STATUS_LABELS } from "../../conversions/constants"
import { ConversionDetailsDialog } from "../conversions/ConversionDetailsDialog"
import { formatWhen } from "../conversions/ConversionStatus"
import { JourneySection } from "../journey/JourneySection"
import type { Report } from "../../dashboard/query"
import { money } from "./Overview"
import { Failure, Loading, modes } from "./Panel"
type Props = { f: Values; change: Change }
function Pagination({ data, change }: { data: { page: number; limit: number; total: number }; change: Change }) {
    const { page, limit, total } = data
    return (
        <div className="flex flex-wrap items-center gap-3">
            <Button appearance="subtle" disabled={page <= 1} onClick={() => change({ page: String(page - 1) })}>
                Anterior
            </Button>
            <span>
                Página {page} · {total} registros
            </span>
            <Button appearance="subtle" disabled={page * limit >= total} onClick={() => change({ page: String(page + 1) })}>
                Próxima
            </Button>
        </div>
    )
}
export function Details({ data, change, diagnosis, slug, f }: Props & { data: Report; diagnosis: boolean; slug: string }) {
    const [leadId, show] = useState<string | null>(null)
    const [entryId, open] = useState<string | null>(null)
    const lead = data.leads.find((item) => item.id === leadId)
    const entry = data.envios.find((item) => item.id === entryId)
    return (
        <section className="space-y-3 text-sm" {...guideTarget("marketing.painel.diagnostico")}>
            {diagnosis ? (
                <Card title="Diagnóstico de envios" description="Aceite confirma o recebimento. Apenas evidência individual confirma a atribuição.">
                    <div className="flex flex-wrap gap-2">
                        {data.resumo.map((r) => (
                            <Button key={r.modo + r.situacao} appearance="subtle" onClick={() => change({ modo: r.modo, situacao: r.situacao })}>
                                {modes[r.modo]} · {DELIVERY_STATUS_LABELS[r.situacao]} ({r.total})
                            </Button>
                        ))}
                    </div>
                </Card>
            ) : (
                <Button appearance="subtle" onClick={() => change({ indicador: "" })}>
                    Voltar ao painel · {indicators[f.indicador as keyof typeof indicators]}
                </Button>
            )}
            {!data.total && (
                <p>
                    <SearchX aria-hidden />
                    Sem registros neste recorte. Amplie o período ou limpe os filtros.
                </p>
            )}
            {data.leads.map((l) => (
                <Card
                    key={l.id}
                    title={l.nome}
                    description={`${l.origemNome} · ${l.campanha ? l.campanhaNome : "Sem campanha identificada"} · Entrada em ${formatWhen(l.entrada)}`}
                >
                    <p>
                        {l.etapa} · {l.responsavelNome} ·{" "}
                        {!l.aberto ? "Encerrado" : l.semAtendimento === null ? "Atendimento indisponível" : l.semAtendimento ? "Sem atendimento" : "Respondido"}
                    </p>
                    <p>
                        {[
                            l.qualificados && "Qualificado",
                            l.demonstracoes && "Demonstração agendada",
                            l.vendas && "Venda",
                            l.receita && money({ [l.receita.moeda]: l.receita.valor }),
                        ]
                            .filter(Boolean)
                            .join(" · ")}
                    </p>
                    <p>{Array.from(new Set(l.envios.map((e) => e.canal + ": " + DELIVERY_STATUS_LABELS[e.situacao]))).join(" · ") || "Sem envio registrado"}</p>
                    <Button appearance="subtle" onClick={() => show(l.id)}>
                        Jornada e conversões
                    </Button>
                    {l.clientId && (
                        <a className="underline" href={`/${slug}/funil/${l.clientId}`}>
                            Abrir ficha
                        </a>
                    )}
                </Card>
            ))}
            {data.envios.map((e) => (
                <Card
                    key={e.id}
                    title={`${e.nome} · ${e.evento}`}
                    description={`${e.plataforma} · ${e.canal} · ${e.vinculo} · ${modes[e.modo]} · ${DELIVERY_STATUS_LABELS[e.situacao]}`}
                >
                    {!e.atual && <strong>Versão anterior ou cancelada</strong>}
                    <p>
                        {e.etapa} ·{" "}
                        {e.proof?.elegivel ? "Elegibilidade confirmada na avaliação" : e.motivos.length ? "Com impedimentos" : "Elegibilidade sem confirmação"}
                    </p>
                    <ol className="my-2 grid gap-2 sm:grid-cols-5">
                        <li>
                            Registro comercial
                            <br />
                            {formatWhen(e.registro)}
                        </li>
                        <li>
                            Transmissão
                            <br />
                            {e.proof?.em ? formatWhen(e.proof.em) : e.proof?.transmitido ? "Confirmada" : "Sem confirmação"}
                        </li>
                        <li>
                            Aceite
                            <br />
                            {e.proof?.aceito ? "Confirmado" : "Sem confirmação"}
                        </li>
                        <li>
                            Processamento
                            <br />
                            {e.proof?.processado ? "Concluído" : e.situacao === "falha" && e.proof?.aceito ? "Falha após aceite" : "Sem confirmação"}
                        </li>
                        <li>
                            Atribuição
                            <br />
                            {e.proof?.atribuido ? "Comprovada" : "Sem prova individual"}
                        </li>
                    </ol>
                    <p>
                        {e.janelaDias != null ? `Janela de conversão: ${e.janelaDias} dias. ` : ""}
                        {e.proof?.atrasoSegundos != null ? `Tempo até a conclusão: ${e.proof.atrasoSegundos} s.` : ""}
                    </p>
                    <p>{e.avisos.join(" · ")}</p>
                    <p>{e.motivos.join(" · ")}</p>
                    {e.situacao === "incerto" && <p>Confira este resultado na plataforma antes de tentar novamente.</p>}
                    {e.proof && e.proof.tentativas.length > 0 && (
                        <details>
                            <summary>Tentativas e avaliações ({e.proof.tentativas.length})</summary>
                            {e.proof.tentativas.map((a, i) => (
                                <p key={i}>
                                    {formatWhen(a.em)} · {DELIVERY_STATUS_LABELS[a.resultado]}
                                </p>
                            ))}
                        </details>
                    )}
                    {e.proxima && <p>Próxima avaliação a partir de {formatWhen(e.proxima)}</p>}
                    <Button appearance="subtle" onClick={() => open(e.id)}>
                        {e.recuperavel ? "Conferir e reprocessar" : "Ver detalhes e tentativas"}
                    </Button>
                </Card>
            ))}
            <Pagination data={data} change={change} />
            {lead && (
                <Modal open title={lead.nome} onOpenChange={(v) => !v && show(null)}>
                    <JourneySection leadId={lead.id} contacts={[]} />
                </Modal>
            )}
            {entry && <ConversionDetailsDialog leadId={entry.leadId} conversionId={entry.conversionId} onClose={() => open(null)} />}
        </section>
    )
}
export function Weekly({ f, change, reset }: Props & { reset: () => void }) {
    const slug = useCompanySlug()
    const id = /^[a-f\d]{24}$/.test(f.semana) ? f.semana : ""
    const brasilia = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
    function encerramento(estado: string, conclusao?: string, fimTentativa?: string) {
        if (estado === "erro" || estado === "interrompida") {
            const rotulo = estado === "erro" ? "Falha" : "Interrupção"
            return `${rotulo}: ${fimTentativa ? brasilia(fimTentativa) : "horário indisponível"}`
        }
        return conclusao ? `Conclusão: ${brasilia(conclusao)}` : "Aguardando conclusão"
    }
    const q = useReport(id ? (`reconciliations/${id}` as const) : "reconciliations", {
        ...f,
        periodo: "todos",
        inicio: "",
        fim: "",
        indicador: "",
        evento: "",
        situacao: "",
        motivo: "",
        recuperavel: "",
    })
    const d = q.data
    return (
        <div className="space-y-3 pt-4 text-sm" {...guideTarget("marketing.painel.reconciliacao")}>
            <Button appearance="subtle" onClick={reset}>
                Limpar filtros
            </Button>
            {id && (
                <Button appearance="subtle" onClick={() => change({ semana: "" })}>
                    Voltar ao histórico
                </Button>
            )}
            {q.isError ? (
                <Failure error={q.error} retry={q.refetch} />
            ) : !d ? (
                <Loading />
            ) : (
                <>
                    <p>{d.aviso}</p>
                    {!d.items.length && <p>Ainda não há conferências. A rotina semanal verifica a última semana encerrada.</p>}
                    {d.items.map((i) => (
                        <Card
                            key={i.id}
                            title={`${i.inicio} a ${i.fim} · ${i.estado === "erro" ? "Com erro" : i.estado}`}
                            description={`Coleta por lotes: ${brasilia(i.coletaInicio)}${i.coletaFim ? " a " + brasilia(i.coletaFim) : ""} · Brasília · ${encerramento(i.estado, i.conclusao, i.fimTentativa)}`}
                        >
                            {i.motivo && <p>{i.motivo}</p>}
                            {!id ? (
                                <Button onClick={() => change({ semana: i.id })}>Conferir diferenças</Button>
                            ) : d.origem === "coleta" ? (
                                <p>
                                    {d.leads} leads · {d.vendas} vendas na coleta
                                </p>
                            ) : null}
                        </Card>
                    ))}
                    {!id && <Pagination data={d} change={change} />}
                    {id && d.origem === "atual" && d.atualizado && (
                        <h3>Recálculo em {brasilia(d.atualizado)} (Brasília) · {d.situacao} · {d.leads} leads · {d.vendas} vendas</h3>
                    )}
                    {id && !d.resultados.length && <p>Sem marcos visíveis para comparar nesta semana.</p>}
                    {d.resultados.map((r) => (
                        <Card
                            key={`${r.destino}:${r.etapa}:${r.modo}`}
                            title={`${r.etapa} · ${r.plataforma} · ${r.nome}`}
                            description={modes[r.modo as keyof typeof modes]}
                        >
                            <p>
                                {r.janelaDias != null ? `Janela de conversão: ${r.janelaDias} dias. ` : "Janela não informada. "}
                                {r.atrasoMaximo != null ? `Maior tempo até a conclusão: ${r.atrasoMaximo} s.` : ""}
                            </p>
                            <p>
                                {r.registros} registros · {r.elegiveis} elegíveis · {r.transmitidos} transmitidos · {r.aceitos} aceitos · {r.processados}{" "}
                                processados · {r.atribuidos ? `${r.atribuidos} atribuições comprovadas` : "Sem prova individual de atribuição"}
                            </p>
                            {(["diagnostico", "visao-geral"] as const).map((tab) => {
                                const params = new URLSearchParams({
                                    periodo: "personalizado",
                                    inicio: d.items[0].inicio,
                                    fim: d.items[0].fim,
                                    destino: r.destino,
                                    etapa: r.etapa,
                                    modo: r.modo,
                                })
                                for (const key of ["origem", "campanha", "criterio", "regional", "filial", "responsavel", "canal", "plataforma"] as const)
                                    if (f[key]) params.set(key, f[key])
                                if (tab === "visao-geral") params.set("indicador", "leads")
                                return (
                                    <a key={tab} className="mr-4 underline" href={`/${slug}/marketing/${tab}?${params}`}>
                                        {tab === "diagnostico" ? "Abrir diagnóstico" : "Ver leads"}
                                    </a>
                                )
                            })}
                            {Object.entries(r.diferencas).map(([text, n]) => (
                                <p key={text}>
                                    {text}: {n}
                                </p>
                            ))}
                        </Card>
                    ))}
                </>
            )}
        </div>
    )
}
