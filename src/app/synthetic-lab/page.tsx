import type { Metadata } from "next";

import { SyntheticIntakeLab } from "@/components/synthetic-intake-lab";

export const metadata: Metadata = {
  title: "Private synthetic intake lab · TermsTrail",
  description:
    "Exercise TermsTrail's guarded PDF, image, pasted-text, and response intake using fictional material only.",
};

export default function SyntheticLabPage() {
  return <SyntheticIntakeLab />;
}
