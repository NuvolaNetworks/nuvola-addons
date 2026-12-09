import NuvolaLaunchClient from "../../../components/NuvolaLaunchClient";

interface LaunchPageProps {
  searchParams: Promise<{ token?: string; next?: string }>;
}

export default async function NuvolaLaunchPage({ searchParams }: LaunchPageProps) {
  const params = await searchParams;
  const token = typeof params.token === "string" && params.token.trim() ? params.token.trim() : null;
  const nextPath =
    typeof params.next === "string" && params.next.startsWith("/") && !params.next.startsWith("//")
      ? params.next
      : "/?nuvola_launched=1";

  return <NuvolaLaunchClient token={token} nextPath={nextPath} />;
}
