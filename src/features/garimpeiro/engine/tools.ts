import { randomUUID } from "node:crypto"
import { tool } from "ai"
import { Types } from "mongoose"
import { z } from "zod"
import { GarimpeiroProspect } from "@/lib/db/models/GarimpeiroProspect"
import { Client } from "@/lib/db/models/Client"
import { GarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import { loggerFor } from "@/lib/logger"
import { GARIMPEIRO_GLOBAL_CHANNEL, ORIGIN_GARIMPEIRO, garimpeiroCompanyChannel } from "@/features/engramind/constants"
import { agentClient, createChannelMemory } from "@/features/engramind/server/memories"
import { AGENT_MEMORY_MAX, DISCARD_REASONS } from "../constants"
import { findDuplicate } from "../services/duplicates"
import { reasonTexts } from "../services/reason-service"
import { appendCandidate, appendStep, bumpConsumption } from "../services/run-service"
import { activeCriteria } from "../services/settings-store"
import { decideReasons, REASON_FITS } from "../utils/reason-check"
import { looksLikePlaceholder, normalizeWhatsapp, prospectKey, scoreCandidate } from "../utils/scoring"
import { deliverCompany, deliverInputSchema } from "./deliver"
import { countReasonUse, discardByReason, recordDiscard, refreshTurnReasons } from "./discard"
import { criterionVerdicts, reasonVerdicts } from "./reason-jev"
import type { GarimpeiroTurnState } from "./types"

/**
 * Ferramentas do turno do Agente Garimpeiro (ZC-50), neutras de motor (o motor de busca fica atrás de
 * `src/lib/web-search`). Os tetos de tamanho ficam nos schemas (os erros que o Prospector do Opex cometia: memória
 * acima de 160/5.000 caracteres). Toda chamada vira um passo da execução; nenhuma ferramenta envia mensagem ou cria
 * acesso. O conteúdo das páginas é dado — o servidor confere tudo o que grava.
 */

const SEARCH_MAX_RESULTS = 10
const PAGE_MAX_CHARS = 6_000
const SNIPPET_MAX_CHARS = 1_200

/** `detalhe` pode ser lido só no fim (ex.: o motor de busca que atendeu, ZC-85). */
async function step<T>(state: GarimpeiroTurnState, rotulo: string, detalhe: string | (() => string), run: () => Promise<T>): Promise<T> {
    const startedAt = Date.now()
    const text = () => (typeof detalhe === "function" ? detalhe() : detalhe)
    try {
        const result = await run()
        await appendStep(state.runId, { tipo: "ferramenta", rotulo, detalhe: text(), durationMs: Date.now() - startedAt }).catch(() => undefined)
        return result
    } catch (error) {
        await appendStep(state.runId, { tipo: "erro", rotulo, detalhe: `${text()} · falhou`, durationMs: Date.now() - startedAt }).catch(() => undefined)
        loggerFor({ companyId: state.companyId, module: "garimpeiro", runId: String(state.runId) }).warn({ err: error, ferramenta: rotulo }, "[garimpeiro] Ferramenta falhou")
        return { erro: "A ferramenta falhou agora; siga com outra candidata ou tente de novo" } as T
    }
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const PROCESSED_MAX = 80

/**
 * Já processadas (ZC-66): os prospects da empresa (com o texto do motivo que barrou, quando houver) e as empresas já
 * desqualificadas no funil (`clients.garimpagem.barrada`, nome + motivo) — lidas na hora, sem backfill.
 */
async function listProcessed(state: GarimpeiroTurnState, busca: string | null) {
    const company = new Types.ObjectId(state.companyId)
    const pattern = busca ? new RegExp(escapeRegex(busca), "i") : null
    const [rows, barred] = await Promise.all([
        GarimpeiroProspect.find({ companyId: company, ...(pattern ? { $or: [{ nome: pattern }, { chave: pattern }] } : {}) })
            .sort({ em: -1 })
            .limit(PROCESSED_MAX)
            .select("nome site resultado motivo motivoId")
            .lean(),
        Client.find({ companyId: company, "garimpagem.barrada": { $ne: null }, ...(pattern ? { $or: [{ nomeFantasia: pattern }, { razaoSocial: pattern }] } : {}) })
            .sort({ "garimpagem.barrada.em": -1 })
            .limit(PROCESSED_MAX)
            .select("nomeFantasia razaoSocial garimpagem.barrada.motivoId")
            .lean() as Promise<Array<{ nomeFantasia?: string | null; razaoSocial: string; garimpagem?: { barrada?: { motivoId: Types.ObjectId } | null } | null }>>,
    ])
    const ids = [...rows.map((row) => (row.motivoId ? String(row.motivoId) : null)), ...barred.map((row) => (row.garimpagem?.barrada ? String(row.garimpagem.barrada.motivoId) : null))].filter((id): id is string => Boolean(id))
    const texts = await reasonTexts(state.companyId, ids)
    const textOf = (id: Types.ObjectId | null | undefined) => (id ? (texts.get(String(id)) ?? null) : null)
    return {
        empresas: rows.map((row) => ({ nome: row.nome, site: row.site, resultado: row.resultado, motivo: row.motivo, ...(row.motivoId ? { motivoDesqualificacao: textOf(row.motivoId) } : {}) })),
        barradas: barred.map((row) => ({ nome: row.nomeFantasia || row.razaoSocial, motivo: textOf(row.garimpagem?.barrada?.motivoId) })),
    }
}

export function buildGarimpeiroTools(state: GarimpeiroTurnState) {
    const criterios = activeCriteria(state.settings)
    const minima = state.settings.pontuacaoMinima ?? 0
    return {
        buscar_empresas_web: tool({
            description: "Busca empresas e páginas na web. Use consultas específicas (segmento, cidade, porte, sinais de compra). Devolve título, endereço e um trecho de cada página.",
            inputSchema: z.object({ consulta: z.string().trim().min(3).max(300), quantidade: z.number().int().min(1).max(SEARCH_MAX_RESULTS) }),
            execute: ({ consulta, quantidade }) => {
                let via = ""
                return step(state, "Busca na web", () => `${consulta}${via}`, async () => {
                    const result = await state.engine.search({ consulta, quantidade, maxCaracteres: SNIPPET_MAX_CHARS, signal: state.signal })
                    via = result.ok && result.motor ? ` · ${result.motor}` : ""
                    if (!result.ok) {
                        state.buscas.falhas++
                        return { erro: "A busca na web falhou agora; tente outra consulta ou encerre o turno" }
                    }
                    state.buscas.ok++
                    await bumpConsumption(state.runId, { buscas: 1, custoBuscaUsd: result.custoUsd ?? 0 })
                    return { resultados: result.data.map((item) => ({ titulo: item.titulo, url: item.url, trecho: item.texto })) }
                })
            },
        }),
        ler_paginas: tool({
            description: "Lê o texto de até 5 páginas (site da candidata, página de contato, redes). Use para confirmar os critérios e coletar os dados.",
            inputSchema: z.object({ urls: z.array(z.string().trim().url()).min(1).max(5) }),
            execute: ({ urls }) => {
                let via = ""
                return step(state, "Leitura de páginas", () => `${urls.join(", ")}${via}`, async () => {
                    const result = await state.engine.contents({ urls, maxCaracteres: PAGE_MAX_CHARS, signal: state.signal })
                    via = result.ok && result.motor ? ` · ${result.motor}` : ""
                    if (!result.ok) {
                        state.buscas.falhas++
                        return { erro: "Não foi possível abrir as páginas agora" }
                    }
                    state.buscas.ok++
                    await bumpConsumption(state.runId, { paginas: urls.length, custoBuscaUsd: result.custoUsd ?? 0 })
                    return { paginas: result.data.map((page) => ({ url: page.url, titulo: page.titulo, texto: page.texto, ...(page.erro ? { erro: page.erro } : {}) })) }
                })
            },
        }),
        verificar_whatsapp: tool({
            description: "Confirma que o número é um WhatsApp real (abre o link público do WhatsApp do número). Obrigatório antes de cadastrar um WhatsApp.",
            inputSchema: z.object({ numero: z.string().trim().min(8).max(30) }),
            execute: ({ numero }) =>
                step(state, "Verificação do WhatsApp", numero, async () => {
                    const digits = normalizeWhatsapp(numero)
                    if (!digits) return { valido: false, motivo: "Não é um celular brasileiro com DDD" }
                    if (looksLikePlaceholder(digits)) return { valido: false, motivo: "Número com cara de exemplo: não cadastre" }
                    // ZC-85: a confirmação libera o cadastro, então só vale o texto da própria página, nunca o escrito por um modelo.
                    const result = await state.engine.contents({ urls: [`https://wa.me/${digits}`], maxCaracteres: 2_000, signal: state.signal, literal: true })
                    if (!result.ok) return { valido: false, motivo: "Não foi possível conferir agora" }
                    await bumpConsumption(state.runId, { paginas: 1, custoBuscaUsd: result.custoUsd ?? 0 })
                    const text = result.data
                        .filter((page) => !page.erro && !page.transcrito)
                        .map((page) => `${page.titulo} ${page.texto}`)
                        .join(" ")
                    const confirmed = /whatsapp/i.test(text) && text.replace(/\D/g, "").includes(digits.slice(2))
                    if (!confirmed) return { valido: false, motivo: "O link do WhatsApp não confirmou o número" }
                    state.validWhatsapp.add(digits)
                    return { valido: true, numero: `+${digits}` }
                }),
        }),
        listar_ja_processadas: tool({
            description: "Empresas já avaliadas para esta empresa em execuções anteriores (entregues ou descartadas, com o motivo de desqualificação quando houver) e as já desqualificadas no funil (`barradas`, com o motivo). Não repita nenhuma nem traga empresa parecida com as barradas.",
            inputSchema: z.object({ busca: z.string().trim().max(100).nullable() }),
            execute: ({ busca }) => step(state, "Já processadas", busca ?? "todas", () => listProcessed(state, busca)),
        }),
        conferir_motivos: tool({
            description:
                "Confere a candidata contra CADA motivo de desqualificação ativo, antes de pontuar. Responda por todos os motivos (sim, nao ou indeterminado) com a justificativa do que leu. Se ela se encaixa em algum, o servidor registra o descarte com o motivo; se todos dão não, ela fica liberada para pontuar e cadastrar.",
            inputSchema: z.object({
                nome: z.string().trim().min(2).max(200),
                site: z.string().trim().max(300).nullable(),
                resumo: z.string().trim().min(20).max(4_000).describe("O que você leu sobre a empresa (segmento, parcerias, ferramentas que usa ou revende, clientes), base da conferência"),
                avaliacoes: z
                    .array(z.object({ motivoId: z.string().trim().max(60).describe("Id do motivo (entre colchetes)"), encaixa: z.enum(REASON_FITS), justificativa: z.string().trim().max(300) }))
                    .max(250),
            }),
            execute: (input) =>
                step(state, "Conferência dos motivos", input.nome, async () => {
                    const key = prospectKey(input.nome, input.site)
                    const motivos = await refreshTurnReasons(state)
                    if (!motivos.length) {
                        state.cleared.set(key, { resumo: input.resumo, motivos: [] })
                        return { encaixa: false, orientacao: "Não há motivos de desqualificação ativos: siga para a duplicidade e a pontuação." }
                    }
                    // O "sim" do agente já barra: o JEV só é consultado quando a resposta dele poderia liberar.
                    let decision = decideReasons(motivos, input.avaliacoes, null)
                    if (decision.tipo === "incompleta") return { erro: "Responda por todos os motivos de desqualificação ativos, com os ids da lista", faltando: decision.faltando, desconhecidos: decision.desconhecidos }
                    if (decision.tipo !== "barrada") decision = decideReasons(motivos, input.avaliacoes, await reasonVerdicts(state, input.resumo, motivos))
                    if (decision.tipo === "barrada") {
                        await discardByReason(state, { nome: input.nome, site: input.site, motivoId: decision.motivoId, detalhe: decision.justificativa || decision.texto })
                        return {
                            encaixa: true,
                            motivo: decision.texto,
                            orientacao: 'Descartada pelo motivo de desqualificação (o descarte foi registrado). Grave com `lembrar` (escopo "empresa") o sinal que a caracterizou e siga para a próxima candidata.',
                        }
                    }
                    if (decision.tipo === "indeterminada") {
                        state.cleared.delete(key)
                        return {
                            encaixa: "indeterminado",
                            motivos: decision.motivos.map((item) => item.texto),
                            orientacao: "Sem liberação: leia as páginas que revelam vínculos (parceiros, clientes, rodapé, sobre) e confira de novo, ou siga para a próxima candidata.",
                        }
                    }
                    state.cleared.set(key, { resumo: input.resumo, motivos: motivos.map((item) => item.id) })
                    return { encaixa: false, orientacao: "Nenhum motivo se aplica: confira a duplicidade e pontue a candidata." }
                }),
        }),
        verificar_duplicidade: tool({
            description: "Confere se a candidata já é cliente, já está no funil, já foi processada ou já foi desqualificada (pelo nome, site, CNPJ e WhatsApp).",
            inputSchema: z.object({ nome: z.string().trim().min(2).max(200), site: z.string().trim().max(300).nullable(), cnpj: z.string().trim().max(30).nullable(), whatsapp: z.string().trim().max(30).nullable() }),
            execute: (input) =>
                step(state, "Duplicidade", input.nome, async () => {
                    const motivo = await findDuplicate(state.companyId, input)
                    return motivo ? { duplicada: true, motivo } : { duplicada: false }
                }),
        }),
        pontuar_candidata: tool({
            description: "Pontua a candidata em TODOS os critérios ativos (com motivos de desqualificação ativos, só depois de liberada em `conferir_motivos`). O servidor soma os pesos dos atendidos e diz se atinge a mínima (abaixo da mínima o descarte é registrado).",
            inputSchema: z.object({
                nome: z.string().trim().min(2).max(200),
                site: z.string().trim().max(300).nullable(),
                resumo: z.string().trim().min(20).max(4_000).describe("O que você leu sobre a empresa (segmento, porte, região, sinais), base da avaliação"),
                avaliacoes: z.array(z.object({ criterioId: z.string(), atende: z.boolean(), justificativa: z.string().trim().max(300) })).min(1),
            }),
            execute: (input) =>
                step(state, "Pontuação", input.nome, async () => {
                    const key = prospectKey(input.nome, input.site)
                    if (state.motivos.length && !state.cleared.has(key)) return { erro: "Confira os motivos de desqualificação com conferir_motivos antes de pontuar, com o mesmo nome e site" }
                    const refs = criterios.map((item) => ({ id: String(item._id), nome: item.nome, peso: item.peso }))
                    const verdicts = await criterionVerdicts(state, input.resumo, criterios.map((item) => ({ id: String(item._id), nome: item.nome, descricao: item.descricao ?? "" })))
                    const { pontuacao, total } = scoreCandidate(refs, input.avaliacoes, verdicts)
                    const aprovada = total >= minima
                    await appendCandidate(state.runId, { nome: input.nome, site: input.site, pontuacao, total, minima, descarte: null, entregue: false })
                    await GarimpeiroSettings.updateOne({ companyId: new Types.ObjectId(state.companyId) }, { $set: { "criterios.$[c].usadoEm": new Date() } }, { arrayFilters: [{ "c.usadoEm": null, "c.arquivado": { $ne: true } }] })
                    if (aprovada) state.approved.set(key, { nome: input.nome, site: input.site, total, pontuacao, resumo: input.resumo })
                    else await recordDiscard(state, { nome: input.nome, site: input.site, motivo: "abaixo_minima", motivoId: null, detalhe: `${total} de ${minima} pontos` })
                    return {
                        total,
                        minima,
                        aprovada,
                        pontuacao: pontuacao.map((item) => ({ criterio: item.nome, peso: item.peso, atende: item.atende })),
                        orientacao: aprovada ? "Aprovada: colete os obrigatórios, confirme o WhatsApp e cadastre." : "Abaixo da mínima: o descarte foi registrado; siga para a próxima candidata.",
                    }
                }),
        }),
        descartar_candidata: tool({
            description: "Registra o descarte de uma candidata (não volta a ser avaliada). Use motivo `desqualificacao` com o motivoId quando ela se encaixa num motivo de desqualificação.",
            inputSchema: z.object({
                nome: z.string().trim().min(2).max(200),
                site: z.string().trim().max(300).nullable(),
                motivo: z.enum(DISCARD_REASONS),
                motivoId: z.string().nullable().describe("Id do motivo de desqualificação (entre colchetes), quando o motivo é desqualificacao"),
                detalhe: z.string().trim().max(300),
            }),
            execute: (input) =>
                step(state, "Descarte", `${input.nome} · ${input.motivo}`, async () => {
                    const motivoId = input.motivo === "desqualificacao" && input.motivoId && Types.ObjectId.isValid(input.motivoId) ? input.motivoId : null
                    if (motivoId && !(await countReasonUse(state, motivoId))) return { erro: "Motivo de desqualificação não encontrado: use um id da lista" }
                    await recordDiscard(state, { ...input, motivoId })
                    return { ok: true }
                }),
        }),
        cadastrar_empresa: tool({
            description: "Cadastra a candidata aprovada como cliente PJ e cria o lead no funil. Só UMA por execução. Os campos da ficha do cliente (campos personalizados) vão em `campos`. O servidor confere a conferência dos motivos de desqualificação (de novo), obrigatórios, campos da ficha, WhatsApp confirmado e duplicidade.",
            inputSchema: deliverInputSchema,
            execute: (input) => step(state, "Cadastro da empresa", input.nome, () => deliverCompany(state, input)),
        }),
        lembrar: tool({
            description: `Grava um aprendizado para as próximas execuções (até ${AGENT_MEMORY_MAX} caracteres). Escopo "empresa" = mercado desta empresa (candidatas, descartes, segmentos, critérios). Escopo "global" = só aprendizado genérico que vale para todas as empresas do CRM (fontes, técnicas de busca), SEM nome de empresa, cliente ou candidata, critério, perfil alvo ou motivo de descarte. Use a mesma chave para atualizar.`,
            inputSchema: z.object({
                texto: z.string().trim().min(10).max(AGENT_MEMORY_MAX),
                escopo: z.enum(["empresa", "global"]),
                chave: z.string().trim().regex(/^[a-z0-9-]{3,60}$/).nullable().describe("Chave curta (minúsculas e hífen) para atualizar a mesma memória, ou null"),
            }),
            execute: ({ texto, escopo, chave }) =>
                step(state, "Memória do agente", escopo, async () => {
                    const channel = escopo === "global" ? GARIMPEIRO_GLOBAL_CHANNEL : garimpeiroCompanyChannel(state.companyId)
                    state.sideEffects = true
                    const memory = await createChannelMemory(channel, { text: texto, key: chave ?? `garimpo-${randomUUID()}`, origin: ORIGIN_GARIMPEIRO }, await agentClient("garimpeiro"))
                    return { ok: true, id: memory.id }
                }),
        }),
        encerrar_turno: tool({
            description: "Termina a execução com um resumo curto do que foi feito (o que buscou, o que entregou ou por que não entregou). Chame por último.",
            inputSchema: z.object({ resumo: z.string().trim().min(5).max(1_000) }),
            execute: async ({ resumo }) => {
                state.resumo = resumo
                return { ok: true }
            },
        }),
    }
}
