import type { Metadata } from "next"
import { cookies } from "next/headers"
import { Inter, JetBrains_Mono } from "next/font/google"
import "./globals.css"
import { cn } from "@/lib/utils"
import { QueryProvider } from "@/lib/react-query/QueryProvider"
import { Toaster } from "@/components/ui/toast"
import { MotionProvider } from "@/components/motion/MotionProvider"
import { PusherConfigBridge } from "@/lib/pusher/PusherConfigBridge"
import { getPusherPublicConfig } from "@/lib/pusher/public-config"
import { ViewAsRoot } from "@/features/view-as/components/ViewAsRoot"
import { APP_TITLE_SUFFIX, TITLE_TEMPLATE } from "@/features/layout/page-titles"
import { themeModeStorageKey } from "@/lib/zaturno/theme-mode"
import { resolveThemeMode, themeModeAttributes } from "@/lib/theme/preference"
import { SidebarPreferenceProvider } from "@/features/layout/components/SidebarPreferenceProvider"
import { isSidebarCollapsed, SIDEBAR_COLLAPSED_COOKIE } from "@/features/layout/sidebar-preference"
import { AuthSessionProvider } from "@/features/auth/components/AuthSessionProvider"
import { auth } from "@/auth"

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] })
const mono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] })

export const metadata: Metadata = {
    // Cada tela declara só o título; a aba mostra "{Título} · Zaturno".
    title: { default: APP_TITLE_SUFFIX, template: TITLE_TEMPLATE },
    description: "CRM multiempresa: funil, atendimento WhatsApp, campanhas e ofertas",
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
    // Key e cluster/URL do Pusher vêm da integração (banco → .env), não do build.
    // A sessão do Auth.js também vem do servidor: o navegador já nasce sabendo se há login.
    const [pusherConfig, cookieStore, session] = await Promise.all([getPusherPublicConfig(), cookies(), auth().catch(() => null)])
    // Tema da pessoa lido no servidor: a página já sai no tema certo, sem piscar (#186).
    const theme = themeModeAttributes(resolveThemeMode(cookieStore.get(themeModeStorageKey)?.value))
    // Menu recolhido em trilho (#188): a escolha também vem do cookie, para a moldura não piscar.
    const sidebarCollapsed = isSidebarCollapsed(cookieStore.get(SIDEBAR_COLLAPSED_COOKIE)?.value)
    // Paleta da plataforma (Zaturno); dentro de um CRM, o layout da empresa aplica a marca dela.
    return (
        <html lang="pt-BR" data-brand="zaturno" {...theme} className={cn(inter.variable, mono.variable)}>
            <body className="min-h-screen bg-background font-sans antialiased">
                <PusherConfigBridge config={pusherConfig} />
                <AuthSessionProvider session={session}>
                    <QueryProvider>
                        <ViewAsRoot>
                            <MotionProvider>
                                <SidebarPreferenceProvider collapsed={sidebarCollapsed}>{children}</SidebarPreferenceProvider>
                                <Toaster richColors position="top-right" />
                            </MotionProvider>
                        </ViewAsRoot>
                    </QueryProvider>
                </AuthSessionProvider>
            </body>
        </html>
    )
}
