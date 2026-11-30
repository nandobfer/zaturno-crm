import * as guias from "@nandobfer/integracoes/guias/server"
import type { AuthContext } from "@/lib/auth/context"
import type { GuideContent } from "../schemas"
import type { GuideDetailDto, GuideRouteOptionDto, GuideSummaryDto, GuideTargetOptionDto, GuideVersionDto } from "../types"
import "./module"

/**
 * Integração "Guias" (ZC-24; módulo `/guias` da biblioteca desde a ZC-76): recurso GLOBAL, sem empresa. Um guia por
 * rota; o rascunho fica no guia e cada publicação gera uma versão imutável que vira a ativa. As regras (rev e 409,
 * auditoria com a origem e o evento do card) são do módulo; as injeções do CRM, de `./module.ts`.
 */

export type GuideActor = Pick<AuthContext, "userId" | "authId">

export const assertContentFitsRoute = (rota: string, content: GuideContent) => guias.assertContentFitsRoute(rota, content)
export const listGuides = (situacao: "ativos" | "inativos" | "arquivados" | "todos" = "todos"): Promise<GuideSummaryDto[]> => guias.listGuides(situacao)
export const getGuideDetail = (id: string): Promise<GuideDetailDto> => guias.getGuideDetail(id)
export const getGuideVersion = (id: string, versao: number): Promise<GuideVersionDto | null> => guias.getGuideVersion(id, versao)
export const listGuideRoutes = (): Promise<GuideRouteOptionDto[]> => guias.listGuideRoutes()
export const listGuideTargets = (rota: string): GuideTargetOptionDto[] => guias.listGuideTargets(rota)
export const initialGuideContent = (titulo: string): GuideContent => guias.initialGuideContent(titulo)

export const createGuide = (input: { rota: string; titulo: string }, actor: GuideActor) => guias.createGuide(input, actor.userId)
export const saveGuideDraft = (id: string, input: { rev: number; conteudo: GuideContent }, actor: GuideActor) => guias.saveGuideDraft(id, input, actor.userId)
export const discardGuideDraft = (id: string, rev: number, actor: GuideActor) => guias.discardGuideDraft(id, rev, actor.userId)
export const publishGuide = (id: string, input: { rev: number; notas: string; reexibir: boolean; conteudo?: GuideContent }, actor: GuideActor) => guias.publishGuide(id, input, actor.userId)
export const activateGuideVersion = (id: string, versao: number, rev: number, actor: GuideActor) => guias.activateGuideVersion(id, versao, rev, actor.userId)
export const setGuideStatus = (id: string, input: { rev: number; ativo?: boolean; arquivado?: boolean }, actor: GuideActor) => guias.setGuideStatus(id, input, actor.userId)
