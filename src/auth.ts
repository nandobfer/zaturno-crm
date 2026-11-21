import NextAuth from "next-auth"
import type { NextRequest } from "next/server"
import { buildAuthConfig } from "@/features/auth/server/auth-config"
import { getAuthIntegrationSettings } from "@/features/auth/services/auth-integration"
import { withPublicOrigin } from "@/lib/http/public-origin"

/**
 * Auth.js v5. A configuração é resolvida a cada requisição (inicialização preguiçosa): o login com
 * Google e a duração da sessão vêm da integração "Autenticação" (banco → `.env` legado).
 * SOMENTE servidor — o middleware não importa este arquivo (ele lê o JWT com `getToken`).
 */
export const { handlers, auth, signIn, signOut } = NextAuth(async () => buildAuthConfig(await getAuthIntegrationSettings()))

/**
 * Sem `AUTH_URL`, o Auth.js monta o `redirect_uri` do Google e o destino do "Sair" com a origem de `req.url`,
 * que no container é o bind interno (`0.0.0.0:PORT`). As rotas recebem a requisição na origem pública.
 */
export const GET = (req: NextRequest) => handlers.GET(withPublicOrigin(req))
export const POST = (req: NextRequest) => handlers.POST(withPublicOrigin(req))
