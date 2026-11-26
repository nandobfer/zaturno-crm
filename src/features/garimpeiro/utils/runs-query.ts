import { RUN_STATUSES, type GarimpeiroRunStatus } from "../constants"

/** Query string do histórico de execuções (`?page=&pageSize=&status=&empresa=`). Módulo PURO (tela e rota). */
export const RUNS_PAGE_SIZE = 20
export const RUNS_PAGE_MAX = 100

export function parseRunsQuery(params: URLSearchParams): { page: number; pageSize: number; status: GarimpeiroRunStatus | null; companyId: string | null } {
    const page = Math.max(1, Math.floor(Number(params.get("page")) || 1))
    const pageSize = Math.min(RUNS_PAGE_MAX, Math.max(1, Math.floor(Number(params.get("pageSize")) || RUNS_PAGE_SIZE)))
    const raw = params.get("status")
    const status = raw && (RUN_STATUSES as readonly string[]).includes(raw) ? (raw as GarimpeiroRunStatus) : null
    const empresa = params.get("empresa")
    return { page, pageSize, status, companyId: empresa && /^[a-f0-9]{24}$/i.test(empresa) ? empresa.toLowerCase() : null }
}
