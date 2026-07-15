import { PROJECT } from "@/lib/project";

export default function Home() {
  return (
    <main>
      <section className="hero" aria-labelledby="page-title">
        <p className="eyebrow">Evidence-linked vehicle quote verification</p>
        <h1 id="page-title">{PROJECT.name}</h1>
        <p className="tagline">{PROJECT.tagline}</p>
        <p className="summary">{PROJECT.hero}</p>
        <aside className="baseline" aria-label="Build status">
          Reproducible baseline established. The offline evidence trail is the
          next mission.
        </aside>
      </section>
    </main>
  );
}
