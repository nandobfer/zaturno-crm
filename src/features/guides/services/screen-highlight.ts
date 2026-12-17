import type { PermissionKey } from "@/lib/permissions/catalog"
import { guideRouteByPattern } from "../catalog/routes"
import { guideTargetById, targetsForRoute, type GuideTargetDef } from "../catalog/targets"
import { GUIDE_LIMITS } from "../constants"
import { matchGuideRoute } from "../utils/route-match"
import type { HighlightAction, ScreenContext } from "../types"

/**
 * Realce pedido pelo agente assistente (ZC-24), só com os elementos IDENTIFICADOS da tela atual: o elemento precisa
 * existir no catálogo, valer para a rota aberta, estar visível na tela (contexto enviado pelo navegador com a
 * mensagem) e a pessoa precisa ter a permissão dele. Qualquer falha vira motivo em texto — nunca realce às cegas.
 */

type CanAny = (keys: readonly PermissionKey[]) => boolean

const allowed = (target: GuideTargetDef, canAny: CanAny) => !target.permissoes?.length || canAny(target.permissoes)

export interface ScreenTargetsView {
    rota: string | null
    tela: string | null
    elementos: { id: string; caminho: string; visivel: boolean }[]
}

/** Elementos destacáveis da tela aberta (os que a pessoa pode ver), marcando os que estão visíveis agora. */
export function screenTargets(tela: ScreenContext | null, canAny: CanAny): ScreenTargetsView {
    const match = tela ? matchGuideRoute(tela.caminho) : null
    if (!tela || !match) return { rota: null, tela: null, elementos: [] }
    const visible = new Set(tela.alvos)
    return {
        rota: match.padrao,
        tela: guideRouteByPattern(match.padrao)?.titulo ?? null,
        elementos: targetsForRoute(match.padrao)
            .filter((target) => allowed(target, canAny))
            .map((target) => ({ id: target.id, caminho: target.caminho, visivel: visible.has(target.id) })),
    }
}

export interface ScreenSnapshotView {
    tela: string | null
    rota: string | null
    /** Só os destacáveis visíveis agora que o perfil da pessoa pode ver. */
    elementos: { id: string; caminho: string }[]
    guia: { titulo: string; passo: number; totalPassos: number; tituloPasso: string; textoPasso: string } | null
}

/** Consulta da tela aberta (ZC-91, `tela_consultar`): título, elementos visíveis permitidos e o passo do guia, se houver. */
export function screenSnapshot(tela: ScreenContext | null, canAny: CanAny): ScreenSnapshotView {
    const view = screenTargets(tela, canAny)
    const guide = tela?.guia
    return {
        tela: view.tela ?? (tela ? tela.caminho : null),
        rota: view.rota,
        elementos: view.elementos.filter((item) => item.visivel).map(({ id, caminho }) => ({ id, caminho })),
        guia: guide ? { titulo: guide.titulo, passo: guide.passo, totalPassos: guide.totalPassos, tituloPasso: guide.tituloPasso, textoPasso: guide.textoPasso } : null,
    }
}

export type HighlightCheck = { ok: true; action: HighlightAction; rota: string } | { ok: false; code: string; motivo: string }

export function checkHighlight(tela: ScreenContext | null, alvos: readonly string[], legenda: string, canAny: CanAny): HighlightCheck {
    const match = tela ? matchGuideRoute(tela.caminho) : null
    if (!tela || !match) return { ok: false, code: "SCREEN_UNKNOWN", motivo: "não sei qual tela a pessoa está vendo; explique em texto onde fica." }
    const ids = [...new Set(alvos)].slice(0, GUIDE_LIMITS.alvos)
    if (!ids.length) return { ok: false, code: "INVALID_INPUT", motivo: "informe ao menos um elemento." }
    const visible = new Set(tela.alvos)
    for (const id of ids) {
        const target = guideTargetById(id)
        if (!target || !targetsForRoute(match.padrao).includes(target)) return { ok: false, code: "TARGET_NOT_ON_SCREEN", motivo: `o elemento ${id} não existe nesta tela; explique em texto em qual tela ou menu ele fica.` }
        if (!allowed(target, canAny)) return { ok: false, code: "FORBIDDEN", motivo: `o perfil da pessoa não vê "${target.caminho}"; explique em texto sem destacar.` }
        if (!visible.has(id)) return { ok: false, code: "TARGET_NOT_VISIBLE", motivo: `"${target.caminho}" não está visível agora (aba, menu ou janela fechada); peça para a pessoa abrir ou explique em texto.` }
    }
    const caption = legenda.trim().slice(0, GUIDE_LIMITS.legenda)
    return { ok: true, rota: match.padrao, action: { kind: "highlight", alvos: ids, legenda: caption } }
}

/**
 * Bloco de contexto do turno nas SESSÕES DE GUIA (fim da mensagem da pessoa, gravado com ela): tela, elementos visíveis
 * e o guia/passo à vista. Nas conversas a tela é consultada sob demanda (`tela_consultar`, ZC-91).
 */
export function screenContextBlock(tela: ScreenContext | null | undefined): string {
    if (!tela) return ""
    const match = matchGuideRoute(tela.caminho)
    const title = match ? guideRouteByPattern(match.padrao)?.titulo : null
    const lines = [`Tela aberta: ${title ?? tela.caminho}.`]
    const visible = tela.alvos.map((id) => guideTargetById(id)?.caminho).filter(Boolean)
    if (visible.length) lines.push(`Elementos destacáveis visíveis (use tela_destacar para mostrar): ${visible.slice(0, 40).join("; ")}.`)
    if (tela.guia) {
        const guide = tela.guia
        lines.push(`A pessoa está no guia "${guide.titulo}", passo ${guide.passo} de ${guide.totalPassos} ("${guide.tituloPasso}": ${guide.textoPasso}). Ajude a partir deste passo.`)
    }
    return lines.join("\n")
}
