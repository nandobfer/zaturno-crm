import mongoose, { Schema, type Model } from "mongoose"
import { PLATFORM_ASSETS, type PlatformAsset } from "@/lib/platform-theme/assets"

/**
 * Tema da plataforma (`platform_theme`, documento único `_id: "global"`), administrado na integração "Tema"
 * (ZC-3). Recurso GLOBAL, como as integrações: vale no login, no hub, na administração e nas empresas sem cor
 * própria. `primaria` ausente/`null` = cor de fábrica; arquivo ausente = padrão de fábrica (`public/brand/`).
 * `version` protege contra edição concorrente da cor (só a cor a incrementa; os arquivos salvam na hora, sem versão).
 */
export interface PlatformThemeAssetDoc {
    key: string
    contentType: string
    atualizadoEm: Date
}

export interface IPlatformTheme {
    _id: string
    primaria: string | null
    assets: Partial<Record<PlatformAsset, PlatformThemeAssetDoc | null>>
    version: number
    updatedBy: string | null
    updatedAt: Date | null
}

const assetSchema = new Schema<PlatformThemeAssetDoc>({ key: String, contentType: String, atualizadoEm: Date }, { _id: false })

const platformThemeSchema = new Schema<IPlatformTheme>(
    {
        _id: { type: String, required: true },
        primaria: { type: String, default: null },
        assets: new Schema(Object.fromEntries(PLATFORM_ASSETS.map((asset) => [asset, { type: assetSchema, default: null }])), { _id: false }),
        version: { type: Number, default: 0 },
        updatedBy: { type: String, default: null },
        updatedAt: { type: Date, default: null },
    },
    { collection: "platform_theme", versionKey: false },
)

export const PLATFORM_THEME_ID = "global"

export const PlatformTheme: Model<IPlatformTheme> =
    (mongoose.models.PlatformTheme as Model<IPlatformTheme>) || mongoose.model<IPlatformTheme>("PlatformTheme", platformThemeSchema)
