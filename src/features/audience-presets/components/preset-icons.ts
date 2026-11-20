import { CalendarClock, FileText, Flame, Gem, Heart, RotateCcw, ShoppingCart, Sprout, Star, Target, Thermometer, Tractor, TrendingUp, Trophy, Truck, UserPlus, Users, type LucideIcon } from "lucide-react"
import type { AudiencePresetIcon } from "../constants"

/** Ícone de cada chave permitida para os públicos prontos (#197). */
export const AUDIENCE_PRESET_ICON: Record<AudiencePresetIcon, LucideIcon> = {
    "rotate-ccw": RotateCcw,
    thermometer: Thermometer,
    "calendar-clock": CalendarClock,
    trophy: Trophy,
    "user-plus": UserPlus,
    users: Users,
    star: Star,
    target: Target,
    "trending-up": TrendingUp,
    "shopping-cart": ShoppingCart,
    gem: Gem,
    flame: Flame,
    sprout: Sprout,
    tractor: Tractor,
    truck: Truck,
    heart: Heart,
    "file-text": FileText,
}
