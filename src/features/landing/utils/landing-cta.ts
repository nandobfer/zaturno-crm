import { APP_HOME_PATH } from "@/lib/auth/paths"
import type { LandingContent } from "../schemas"

export interface LandingCta {
    label: string
    href: string
}

export interface LandingCtas {
    primary: LandingCta
    /** Só para quem não entrou: "Entrar". */
    secondary: LandingCta | null
}

/**
 * Botões da página de apresentação (regra única do topo, do início e do convite final). Com sessão: só "Acessar meus
 * CRMs" (início do app). Sem sessão: "Testar agora" (cadastro; com o cadastro fechado, a entrada) e "Entrar". Os
 * textos vêm da integração "Landing Page" (ZC-14); os destinos são sempre estes.
 */
export function landingCtas({ signedIn, signupOpen, labels }: { signedIn: boolean; signupOpen: boolean; labels: LandingContent["botoes"] }): LandingCtas {
    if (signedIn) return { primary: { label: labels.acessarMeusCrms, href: APP_HOME_PATH }, secondary: null }
    return {
        primary: { label: labels.testarAgora, href: signupOpen ? "/sign-up" : "/sign-in" },
        secondary: { label: labels.entrar, href: "/sign-in" },
    }
}
