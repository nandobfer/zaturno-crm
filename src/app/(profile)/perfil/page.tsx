import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { ProfileView } from "@/features/users/components/profile/ProfileView"

export const metadata: Metadata = { title: PAGE_TITLES.profile }

export default function ProfilePage() {
    return <ProfileView />
}
