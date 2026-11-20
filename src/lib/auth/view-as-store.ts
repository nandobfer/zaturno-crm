import { AsyncLocalStorage } from "node:async_hooks"
import type { ViewAsInfo } from "./context"

/**
 * Marcador da simulação ("visualizar como") da requisição em curso. Os wrappers de rota
 * (`withCompanyRoute`/`withAuthRoute`) executam o handler dentro do `run`; `recordAudit` e
 * `loggerFor` leem daqui, sem que cada serviço precise repassar o marcador.
 */

export type ViewAsAuditMarker = ViewAsInfo["marker"]

const storage = new AsyncLocalStorage<ViewAsAuditMarker | null>()

export function runWithViewAs<T>(marker: ViewAsAuditMarker | null | undefined, fn: () => T): T {
    return storage.run(marker ?? null, fn)
}

export function currentViewAsMarker(): ViewAsAuditMarker | null {
    return storage.getStore() ?? null
}
