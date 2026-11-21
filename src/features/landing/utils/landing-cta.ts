import { APP_HOME_PATH } from "@/lib/auth/paths"
import { LANDING_CTA } from "../content"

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
 * CRMs" (início do app). Sem sessão: "Testar agora" (cadastro; com o cadastro fechado, a entrada) e "Entrar".
 */
export function landingCtas({ signedIn, signupOpen }: { signedIn: boolean; signupOpen: boolean }): LandingCtas {
    if (signedIn) return { primary: { label: LANDING_CTA.myCrms, href: APP_HOME_PATH }, secondary: null }
    return {
        primary: { label: LANDING_CTA.signUp, href: signupOpen ? "/sign-up" : "/sign-in" },
        secondary: { label: LANDING_CTA.signIn, href: "/sign-in" },
    }
}
