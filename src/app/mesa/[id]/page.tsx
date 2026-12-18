import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DiceRoom } from "@/components/dice/dice-room";
import { requireMember } from "@/server/campaigns";
import { diceStyleOf, rollableCharacters } from "@/server/dice/rolls";
import { AppError } from "@/server/errors";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Mesa de dados" };

export default async function DiceTablePage({ params }: PageProps<"/mesa/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  let data;
  try {
    data = requireMember(user.id, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  return (
    <DiceRoom
      campaignId={id}
      campaignName={data.campaign.name}
      me={{ id: user.id, name: user.name, role: data.role }}
      initialStyle={diceStyleOf(user.id)}
      characters={rollableCharacters(user.id, id)}
    />
  );
}
