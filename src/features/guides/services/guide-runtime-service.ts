import * as guias from "@nandobfer/integracoes/guias/server"
import type { GuideCurrentDto, GuideRuntimeDto } from "../types"
import "./module"

/**
 * Guias na tela da pessoa (ZC-24; módulo `/guias` da biblioteca desde a ZC-76). Vale para todo usuário logado; a marca
 * "já viu" é por pessoa e por guia (qualquer dispositivo ou empresa) e guarda a maior versão vista. Exibição
 * automática: nunca viu, ou a versão ativa foi publicada com "Mostrar de novo" e é posterior à vista.
 */

export const shouldAutoShow = guias.shouldAutoShow

/** Guia ativo da tela (pelo caminho real) e se ele abre sozinho. Nunca lança: erro vira "sem guia" e vai para o log. */
export const getCurrentGuide = (caminho: string, userId: string): Promise<GuideCurrentDto> => guias.getCurrentGuide(caminho, userId)

/** Versão ativa para reabrir pela lista de sessões (inativo, arquivado ou inexistente → 404). */
export const getRuntimeGuide = (id: string): Promise<GuideRuntimeDto> => guias.getRuntimeGuide(id)

/** Guia aberto de fato na tela: grava "já viu" e garante a sessão do guia no assistente. Devolve o id da sessão. */
export const markGuideOpened = (id: string, versao: number, userId: string, companyId: string | null): Promise<{ sessaoId: string }> => guias.markGuideOpened<{ sessaoId: string }>(id, versao, userId, companyId)

/** Elementos do guia não encontrados na tela da pessoa: só os da versão ativa contam (aviso do editor). */
export const reportMissingTargets = (id: string, versao: number, alvos: readonly string[]) => guias.reportMissingTargets(id, versao, alvos)
