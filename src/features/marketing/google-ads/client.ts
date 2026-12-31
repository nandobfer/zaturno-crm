import { observeGoogleCall } from "@/lib/analytics/metrics"
import { GOOGLE_PROCESSING } from "./constants"
import type { buildIngestBody } from "./payload"
import { parseRejection, type DestinationStatus, type GoogleRejection } from "./reasons"

/** Chamadas ao Google por `fetch`, sem SDK. Nenhum corpo, token ou texto de erro sai daqui. */

const DATA_MANAGER = "https://datamanager.googleapis.com/v1"
const ADS = "https://googleads.googleapis.com/v26"

export class GoogleApiError extends Error {
    constructor(readonly rejection: GoogleRejection) {
        super(`Google recusou a chamada (${rejection.status})`)
        this.name = "GoogleApiError"
    }
}

/** Sem resposta que prove o resultado: o Google pode ter executado a chamada. */
export class GoogleUnknownError extends Error {
    constructor() {
        super("O Google não confirmou a chamada")
        this.name = "GoogleUnknownError"
    }
}

type Operation = "envio" | "validacao" | "consulta" | "descoberta"

async function call<T>(operation: Operation, url: string, token: string, init: { method?: "GET" | "POST"; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
    let response: Response
    let text: string
    try {
        response = await fetch(url, {
            method: init.method ?? "GET",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
            body: init.body === undefined ? undefined : JSON.stringify(init.body),
            signal: AbortSignal.timeout(GOOGLE_PROCESSING.timeoutMs),
            cache: "no-store",
        })
        text = await response.text()
    } catch {
        observeGoogleCall(operation, "error")
        throw new GoogleUnknownError()
    }
    let body: unknown = null
    try {
        body = JSON.parse(text)
    } catch {
        // Corpo que não é JSON: vale só o status.
    }
    if (response.ok && body) {
        observeGoogleCall(operation, "success")
        return body as T
    }
    observeGoogleCall(operation, response.status >= 400 && response.status < 500 ? "rejected" : "error")
    // 503 é recusa antes de executar; os outros 5xx e um 200 ilegível não provam nada.
    if (response.ok || (response.status >= 500 && response.status !== 503)) throw new GoogleUnknownError()
    throw new GoogleApiError(parseRejection(response.status, body))
}

export const ingestEvents = (token: string, body: ReturnType<typeof buildIngestBody>) =>
    call<{ requestId?: string; fieldWarnings?: unknown[] }>(body.validateOnly ? "validacao" : "envio", `${DATA_MANAGER}/events:ingest`, token, { method: "POST", body })

export const retrieveStatus = (token: string, requestId: string) =>
    call<{ requestStatusPerDestination?: DestinationStatus[] }>("consulta", `${DATA_MANAGER}/requestStatus:retrieve?requestId=${encodeURIComponent(requestId)}`, token)

export async function listAccessibleCustomers(token: string): Promise<string[]> {
    const { resourceNames = [] } = await call<{ resourceNames?: string[] }>("descoberta", `${ADS}/customers:listAccessibleCustomers`, token)
    return resourceNames.map((name) => name.replace("customers/", ""))
}

/** Consulta GAQL de leitura, com todas as páginas. */
export async function searchAds<T>(token: string, customerId: string, loginId: string, query: string): Promise<T[]> {
    const rows: T[] = []
    let pageToken: string | undefined
    do {
        const page = await call<{ results?: T[]; nextPageToken?: string }>("descoberta", `${ADS}/customers/${customerId}/googleAds:search`, token, { method: "POST", body: { query, pageToken }, headers: { "login-customer-id": loginId } })
        rows.push(...(page.results ?? []))
        pageToken = page.nextPageToken || undefined
    } while (pageToken)
    return rows
}
