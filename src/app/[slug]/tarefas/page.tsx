import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { TasksView } from "@/features/tasks/components/TasksView"

export const metadata: Metadata = { title: PAGE_TITLES.tasks }

export default function TarefasPage() {
    return <TasksView />
}
