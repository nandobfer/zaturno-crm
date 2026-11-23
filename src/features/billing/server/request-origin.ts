import { appBaseUrl } from "@/lib/http/app-base-url"
import { resolvePublicOrigin } from "@/lib/http/public-origin"

/** URL base pública para os retornos do checkout e o webhook (nunca o endereço de bind do container). */
export function publicBaseOf(req: Request): string {
    return appBaseUrl(resolvePublicOrigin(req.headers, req.url))
}
