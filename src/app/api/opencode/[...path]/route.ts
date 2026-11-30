import { integrations } from "@/lib/integrations/runtime"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Cota da assinatura OpenCode Go (aba Consumo do provedor, módulo `/ia` da biblioteca; ZC-75): `quota/go` e
 * `quota/go/refresh`. Sessão do usuário + permissão de "Provedores de IA"; não é endpoint público por token.
 */
export const { GET, POST, PUT, PATCH, DELETE } = integrations.nextHandlers("opencode")
