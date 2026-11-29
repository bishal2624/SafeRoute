import { SharedJourneyView } from "@/components/share/SharedJourneyView";

export default async function SharedJourneyPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <SharedJourneyView token={token} />;
}
