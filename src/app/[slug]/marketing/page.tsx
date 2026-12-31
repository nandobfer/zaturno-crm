import { MarketingScreen } from "@/features/marketing/components/dashboard/MarketingScreen"
export const metadata = { title: "Marketing" }
export default async function MarketingPage({ params }: { params: Promise<{ slug: string }> }) {
    return <MarketingScreen slug={(await params).slug} />
}
