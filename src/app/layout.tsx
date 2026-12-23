import type { Metadata, Viewport } from "next"
import { cookies } from "next/headers"
import Script from "next/script"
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
import { themeModeAttributes } from "@nandobfer/integracoes/tema"
import { legacyThemeModeScript, resolveStoredThemeMode, themeModeStorageKey } from "@/lib/zaturno/theme-mode"
import { SidebarPreferenceProvider } from "@/features/layout/components/SidebarPreferenceProvider"
import { isSidebarCollapsed, SIDEBAR_COLLAPSED_COOKIE } from "@/features/layout/sidebar-preference"
import { AuthSessionProvider } from "@/features/auth/components/AuthSessionProvider"
import { auth } from "@/auth"
import { derivePlatformTheme, platformThemeCss } from "@/lib/platform-theme/derive"
import { platformBrandUrls, platformIcons } from "@/lib/platform-theme/assets"
import { getPlatformThemeState } from "@/features/platform-theme/services/platform-theme-service"
import { PlatformBrandProvider } from "@/features/platform-theme/components/PlatformBrandProvider"
import { PlatformThemeRealtime } from "@/features/platform-theme/components/PlatformThemeRealtime"
import { PWA_DESCRIPTION, PWA_NAME, pwaThemeColors, pwaVersionStamp, themeColorFor } from "@/lib/platform-theme/pwa"
import { ServiceWorkerRegistrar } from "@/features/pwa/components/ServiceWorkerRegistrar"
import { ThemeColorSync } from "@/features/pwa/components/ThemeColorSync"
import { UmamiAnalytics } from "@/lib/analytics/UmamiAnalytics"
import { isTelemetryProduction } from "@/lib/analytics/production"

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] })
const mono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] })

export async function generateMetadata(): Promise<Metadata> {
    // Favicon da integração Tema (ou o de fábrica): por metadata, e não por src/app/icon.png, que teria prioridade.
    const { primaria, versions } = await getPlatformThemeState()
    const icons = platformIcons(versions, primaria)
    return {
        // Cada tela declara só o título; a aba mostra "{Título} · Zaturno".
        title: { default: APP_TITLE_SUFFIX, template: TITLE_TEMPLATE },
        description: PWA_DESCRIPTION,
        applicationName: PWA_NAME,
        icons: { icon: icons.icon, apple: icons.apple },
        // App instalável no iOS (ZC-49): tela cheia, barra de status preta e o conteúdo começando abaixo dela.
        appleWebApp: { capable: true, title: PWA_NAME, statusBarStyle: "black" },
    }
}

/**
 * Viewport (ZC-49): `viewport-fit=cover` para o app instalado usar a tela toda (as margens do notch e da barra de gestos
 * ficam com os utilitários `*-safe`) e a cor da barra do sistema igual à barra superior no tema da pessoa.
 */
export async function generateViewport(): Promise<Viewport> {
    const [cookieStore, { primaria }] = await Promise.all([cookies(), getPlatformThemeState()])
    const mode = resolveStoredThemeMode(cookieStore.get(themeModeStorageKey)?.value)
    return { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: themeColorFor(mode, primaria) }
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
    // Key e cluster/URL do Pusher vêm da integração (banco → .env), não do build.
    // A sessão do Auth.js também vem do servidor: o navegador já nasce sabendo se há login.
    const [pusherConfig, cookieStore, session, platformTheme] = await Promise.all([
        getPusherPublicConfig(),
        cookies(),
        auth().catch(() => null),
        getPlatformThemeState(),
    ])
    // Tema da pessoa lido no servidor: a página já sai no tema certo, sem piscar (#186). O antigo "Padrão" abre no Claro.
    const theme = themeModeAttributes(resolveStoredThemeMode(cookieStore.get(themeModeStorageKey)?.value))
    // Menu recolhido em trilho (#188): a escolha também vem do cookie, para a moldura não piscar.
    const sidebarCollapsed = isSidebarCollapsed(cookieStore.get(SIDEBAR_COLLAPSED_COOKIE)?.value)
    // Paleta da plataforma (Zaturno, integração Tema: tudo sai da cor primária); dentro de um CRM, o layout da
    // empresa aplica a marca dela. Sem cor salva, vale o tema de fábrica de crm.css.
    const themeCss = platformTheme.primaria ? platformThemeCss(derivePlatformTheme(platformTheme.primaria)) : ""
    return (
        <html lang="pt-BR" data-brand="zaturno" {...theme} className={cn(inter.variable, mono.variable)}>
            <body className="min-h-screen bg-background font-sans antialiased">
                {/* Regrava o antigo "Padrão" guardado como Claro (ZC-79); não mexe na página, já renderizada no Claro. */}
                <Script id="theme-mode-legacy" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: legacyThemeModeScript() }} />
                {isTelemetryProduction() && <UmamiAnalytics />}
                {themeCss && <style data-platform-theme="">{themeCss}</style>}
                <PusherConfigBridge config={pusherConfig} />
                <ServiceWorkerRegistrar version={pwaVersionStamp(platformTheme)} />
                <ThemeColorSync colors={pwaThemeColors(platformTheme.primaria)} />
                <AuthSessionProvider session={session}>
                    <QueryProvider>
                        <PlatformThemeRealtime enabled={Boolean(session)} />
                        <PlatformBrandProvider urls={platformBrandUrls(platformTheme.versions)}>
                            <ViewAsRoot>
                                <MotionProvider>
                                    <SidebarPreferenceProvider collapsed={sidebarCollapsed}>{children}</SidebarPreferenceProvider>
                                    <Toaster richColors position="top-right" />
                                </MotionProvider>
                            </ViewAsRoot>
                        </PlatformBrandProvider>
                    </QueryProvider>
                </AuthSessionProvider>
            </body>
        </html>
    )
}
