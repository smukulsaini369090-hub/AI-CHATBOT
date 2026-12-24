import { AppShell } from "@/components/layout/AppShell";

interface ChatPageProps {
  params: Promise<{ chatId: string }>;
}

export default async function ChatPage({ params }: ChatPageProps) {
  const { chatId } = await params;
  return <AppShell initialChatId={chatId} />;
}
