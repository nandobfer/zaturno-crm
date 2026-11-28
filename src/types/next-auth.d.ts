import type { DefaultSession } from "next-auth"

/** Sessão do Auth.js no CRM: `user.id` é o `authId` do perfil (`users.authId = String(_id)`). */
declare module "next-auth" {
    interface Session {
        user: DefaultSession["user"] & { id: string; sessionVersion?: number }
    }
}

declare module "next-auth" {
    interface User {
        sessionVersion?: number
    }
}

declare module "next-auth/jwt" {
    interface JWT {
        /** `authId` do perfil. */
        id?: string
        /** `users.sessionVersion` no login (ZC-71): sair encerra todas as sessões abertas da conta. */
        sv?: number
    }
}
