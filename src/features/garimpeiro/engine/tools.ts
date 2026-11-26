import { randomUUID } from "node:crypto"
import { tool } from "ai"
import { Types } from "mongoose"
import { z } from "zod"
import { GarimpeiroProspect } from "@/lib/db/models/GarimpeiroProspect"
import { GarimpeiroReason } from "@/lib/db/models/GarimpeiroReason"
import { GarimpeiroRun } from "@/lib/db/models/GarimpeiroRun"
import { GarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import { loggerFor } from "@/lib/logger"
import { askJevSystemOne } from "@/lib/ai/jev"
import { classifyNoul, JEV_TOOL_THRESHOLDS } from "@/lib/ai/jev-decisions"
import { GARIMPEIRO_GLOBAL_CHANNEL, ORIGIN_GARIMPEIRO, garimpeiroCompanyChannel } from "@/features/engramind/constants"
import { agentClient, createChannelMemory } from "@/features/engramind/server/memories"
import { AGENT_MEMORY_MAX, DISCARD_REASONS, type DiscardReason } from "../constants"
import { findDuplicate } from "../services/duplicates"
import { appendCandidate, appendStep, bumpConsumption } from "../services/run-service"
import { activeCriteria } from "../services/settings-store"
import { looksLikePlaceholder, normalizeWhatsapp, prospectKey, scoreCandidate, type JevVerdict } from "../utils/scoring"
import { deliverCompany, deliverInputSchema } from "./deliver"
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

async function step<T>(state: GarimpeiroTurnState, rotulo: string, detalhe: string, run: () => Promise<T>): Promise<T> {
    const startedAt = Date.now()
    try {
        const result = await run()
        await appendStep(state.runId, { tipo: "ferramenta", rotulo, detalhe, durationMs: Date.now() - startedAt }).catch(() => undefined)
        return result
    } catch (error) {
        await appendStep(state.runId, { tipo: "erro", rotulo, detalhe: `${detalhe} · falhou`, durationMs: Date.now() - startedAt }).catch(() => undefined)
        loggerFor({ companyId: state.companyId, module: "garimpeiro", runId: String(state.runId) }).warn({ err: error, ferramenta: rotulo }, "[garimpeiro] Ferramenta falhou")
        return { erro: "A ferramenta falhou agora; siga com outra candidata ou tente de novo" } as T
    }
}

async function recordDiscard(state: GarimpeiroTurnState, input: { nome: string; site: string | null; motivo: DiscardReason; motivoId: string | null; detalhe: string }) {
    const key = prospectKey(input.nome, input.site)
    await GarimpeiroProspect.updateOne(
        { companyId: new Types.ObjectId(state.companyId), chave: key, resultado: { $ne: "entregue" } },
        { $set: { nome: input.nome, site: input.site, resultado: "descartada", motivo: input.motivo, detalhe: input.detalhe, runId: state.runId, em: new Date() } },
        { upsert: true },
    ).catch((error: unknown) => {
        if ((error as { code?: number }).code !== 11000) throw error
    })
    state.approved.delete(key)
    const descarte = { motivo: input.motivo, motivoId: input.motivoId, detalhe: input.detalhe }
    const updated = await GarimpeiroRun.updateOne({ _id: state.runId, "candidatas.nome": input.nome }, { $set: { "candidatas.$.descarte": descarte } })
    if (!updated.matchedCount) await appendCandidate(state.runId, { nome: input.nome, site: input.site, pontuacao: [], total: 0, minima: state.settings.pontuacaoMinima ?? 0, descarte, entregue: false })
}

async function jevVerdicts(state: GarimpeiroTurnState, resumo: string, criterios: ReturnType<typeof activeCriteria>): Promise<Map<string, JevVerdict> | null> {
    if (!state.feature.jev.enabled || !state.feature.jev.model) return null
    const questions = Object.fromEntries(
        criterios.map((item) => [String(item._id), { type: "noul" as const, instructions: `A empresa descrita atende a este critério? ${item.nome}${item.descricao ? ` — ${item.descricao}` : ""}` }]),
    )
    try {
        const response = await askJevSystemOne({
            model: state.feature.jev.model,
            fallbackModels: state.feature.jev.fallbacks.map((item) => item.model).filter((model): model is string => Boolean(model)),
            state: { empresa: resumo },
            questions,
            usage: { feature: "garimpeiro", companyId: state.companyId },
            signal: state.signal,
        })
        await bumpConsumption(state.runId, { jev: 1 })
        const verdicts = new Map<string, JevVerdict>()
        for (const item of criterios) {
            const answer = response.answers[String(item._id)]
            verdicts.set(String(item._id), answer?.type === "noul" ? classifyNoul(answer.noul, JEV_TOOL_THRESHOLDS) : "falha")
        }
        return verdicts
    } catch {
        // JEV fora do ar, 429/529 ou falha: vale a avaliação do modelo em todos os critérios.
        return null
    }
}

export function buildGarimpeiroTools(state: GarimpeiroTurnState) {
    const criterios = activeCriteria(state.settings)
    const minima = state.settings.pontuacaoMinima ?? 0
    return {
        buscar_empresas_web: tool({
            description: "Busca empresas e páginas na web. Use consultas específicas (segmento, cidade, porte, sinais de compra). Devolve título, endereço e um trecho de cada página.",
            inputSchema: z.object({ consulta: z.string().trim().min(3).max(300), quantidade: z.number().int().min(1).max(SEARCH_MAX_RESULTS) }),
            execute: ({ consulta, quantidade }) =>
                step(state, "Busca na web", consulta, async () => {
                    const result = await state.engine.search({ consulta, quantidade, maxCaracteres: SNIPPET_MAX_CHARS, signal: state.signal })
                    if (!result.ok) {
                        state.buscas.falhas++
                        return { erro: "A busca na web falhou agora; tente outra consulta ou encerre o turno" }
                    }
                    state.buscas.ok++
                    await bumpConsumption(state.runId, { buscas: 1, custoBuscaUsd: result.custoUsd ?? 0 })
                    return { resultados: result.data.map((item) => ({ titulo: item.titulo, url: item.url, trecho: item.texto })) }
                }),
        }),
        ler_paginas: tool({
            description: "Lê o texto de até 5 páginas (site da candidata, página de contato, redes). Use para confirmar os critérios e coletar os dados.",
            inputSchema: z.object({ urls: z.array(z.string().trim().url()).min(1).max(5) }),
            execute: ({ urls }) =>
                step(state, "Leitura de páginas", urls.join(", "), async () => {
                    const result = await state.engine.contents({ urls, maxCaracteres: PAGE_MAX_CHARS, signal: state.signal })
                    if (!result.ok) {
                        state.buscas.falhas++
                        return { erro: "Não foi possível abrir as páginas agora" }
                    }
                    state.buscas.ok++
                    await bumpConsumption(state.runId, { paginas: urls.length, custoBuscaUsd: result.custoUsd ?? 0 })
                    return { paginas: result.data.map((page) => ({ url: page.url, titulo: page.titulo, texto: page.texto, ...(page.erro ? { erro: page.erro } : {}) })) }
                }),
        }),
        verificar_whatsapp: tool({
            description: "Confirma que o número é um WhatsApp real (abre o link público do WhatsApp do número). Obrigatório antes de cadastrar um WhatsApp.",
            inputSchema: z.object({ numero: z.string().trim().min(8).max(30) }),
            execute: ({ numero }) =>
                step(state, "Verificação do WhatsApp", numero, async () => {
                    const digits = normalizeWhatsapp(numero)
                    if (!digits) return { valido: false, motivo: "Não é um celular brasileiro com DDD" }
                    if (looksLikePlaceholder(digits)) return { valido: false, motivo: "Número com cara de exemplo: não cadastre" }
                    const result = await state.engine.contents({ urls: [`https://wa.me/${digits}`], maxCaracteres: 2_000, signal: state.signal })
                    if (!result.ok) return { valido: false, motivo: "Não foi possível conferir agora" }
                    await bumpConsumption(state.runId, { paginas: 1, custoBuscaUsd: result.custoUsd ?? 0 })
                    const text = result.data.map((page) => `${page.titulo} ${page.texto}`).join(" ")
                    const confirmed = /whatsapp/i.test(text) && text.replace(/\D/g, "").includes(digits.slice(2))
                    if (!confirmed) return { valido: false, motivo: "O link do WhatsApp não confirmou o número" }
                    state.validWhatsapp.add(digits)
                    return { valido: true, numero: `+${digits}` }
                }),
        }),
        listar_ja_processadas: tool({
            description: "Empresas já avaliadas para esta empresa em execuções anteriores (entregues ou descartadas). Não repita nenhuma.",
            inputSchema: z.object({ busca: z.string().trim().max(100).nullable() }),
            execute: ({ busca }) =>
                step(state, "Já processadas", busca ?? "todas", async () => {
                    const filter: Record<string, unknown> = { companyId: new Types.ObjectId(state.companyId) }
                    if (busca) filter.$or = [{ nome: new RegExp(busca.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }, { chave: new RegExp(busca.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }]
                    const rows = await GarimpeiroProspect.find(filter).sort({ em: -1 }).limit(80).select("nome site resultado motivo").lean()
                    return { empresas: rows.map((row) => ({ nome: row.nome, site: row.site, resultado: row.resultado, motivo: row.motivo })) }
                }),
        }),
        verificar_duplicidade: tool({
            description: "Confere se a candidata já é cliente, já está no funil ou já foi processada (pelo nome, site, CNPJ e WhatsApp).",
            inputSchema: z.object({ nome: z.string().trim().min(2).max(200), site: z.string().trim().max(300).nullable(), cnpj: z.string().trim().max(30).nullable(), whatsapp: z.string().trim().max(30).nullable() }),
            execute: (input) =>
                step(state, "Duplicidade", input.nome, async () => {
                    const motivo = await findDuplicate(state.companyId, input)
                    return motivo ? { duplicada: true, motivo } : { duplicada: false }
                }),
        }),
        pontuar_candidata: tool({
            description: "Pontua a candidata em TODOS os critérios ativos. O servidor soma os pesos dos atendidos e diz se atinge a mínima (abaixo da mínima o descarte é registrado).",
            inputSchema: z.object({
                nome: z.string().trim().min(2).max(200),
                site: z.string().trim().max(300).nullable(),
                resumo: z.string().trim().min(20).max(4_000).describe("O que você leu sobre a empresa (segmento, porte, região, sinais), base da avaliação"),
                avaliacoes: z.array(z.object({ criterioId: z.string(), atende: z.boolean(), justificativa: z.string().trim().max(300) })).min(1),
            }),
            execute: (input) =>
                step(state, "Pontuação", input.nome, async () => {
                    const refs = criterios.map((item) => ({ id: String(item._id), nome: item.nome, peso: item.peso }))
                    const verdicts = await jevVerdicts(state, input.resumo, criterios)
                    const { pontuacao, total } = scoreCandidate(refs, input.avaliacoes, verdicts)
                    const aprovada = total >= minima
                    await appendCandidate(state.runId, { nome: input.nome, site: input.site, pontuacao, total, minima, descarte: null, entregue: false })
                    await GarimpeiroSettings.updateOne({ companyId: new Types.ObjectId(state.companyId) }, { $set: { "criterios.$[c].usadoEm": new Date() } }, { arrayFilters: [{ "c.usadoEm": null, "c.arquivado": { $ne: true } }] })
                    if (aprovada) state.approved.set(prospectKey(input.nome, input.site), { nome: input.nome, site: input.site, total, pontuacao })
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
            description: "Registra o descarte de uma candidata (não volta a ser avaliada). Use motivo `desqualificacao` com o motivoId quando ela se parece com um motivo de desqualificação.",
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
                    if (motivoId) {
                        const reason = await GarimpeiroReason.findOneAndUpdate({ _id: motivoId, companyId: new Types.ObjectId(state.companyId), arquivado: false, mescladoEm: null }, { $inc: { barradas: 1 } })
                        if (!reason) return { erro: "Motivo de desqualificação não encontrado: use um id da lista" }
                    }
                    await recordDiscard(state, { ...input, motivoId })
                    return { ok: true }
                }),
        }),
        cadastrar_empresa: tool({
            description: "Cadastra a candidata aprovada como cliente PJ e cria o lead no funil. Só UMA por execução. Os campos da ficha do cliente (campos personalizados) vão em `campos`. O servidor confere obrigatórios, campos da ficha, WhatsApp confirmado e duplicidade.",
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
