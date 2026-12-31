import type { CompanyContext } from "@/lib/auth/context"
import { systemCompanyContext } from "@/lib/auth/system-context"
import { GARIMPEIRO_ACTOR, GARIMPEIRO_NAME } from "../constants"

/** Contexto de empresa do Agente Garimpeiro (SOMENTE servidor, ZC-50): autoria "agente-garimpeiro" na auditoria. */
export const garimpeiroCompanyContext = (companyId: string): Promise<CompanyContext | null> => systemCompanyContext(companyId, { id: GARIMPEIRO_ACTOR, nome: GARIMPEIRO_NAME })
