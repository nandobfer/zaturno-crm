import NextAuth from "next-auth"
import { buildAuthConfig } from "@/features/auth/server/auth-config"
import { getAuthIntegrationSettings } from "@/features/auth/services/auth-integration"

/**
 * Auth.js v5. A configuração é resolvida a cada requisição (inicialização preguiçosa): o login com
 * Google e a duração da sessão vêm da integração "Autenticação" (banco → `.env` legado).
 * SOMENTE servidor — o middleware não importa este arquivo (ele lê o JWT com `getToken`).
 */
export const { handlers, auth, signIn, signOut } = NextAuth(async () => buildAuthConfig(await getAuthIntegrationSettings()))

export const { GET, POST } = handlers
