import { TrailWorkspace } from "@/components/trail-workspace";
import { buildCanonicalDemo } from "@/fixtures/canonical-demo";

export default async function Home() {
  return <TrailWorkspace demo={await buildCanonicalDemo()} />;
}
