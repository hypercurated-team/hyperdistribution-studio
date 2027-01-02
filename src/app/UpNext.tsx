import type { Route, ScreenProps } from "./App";
import { dayLabel, type Post } from "./store";
import { Mono } from "./ui";

const LIMIT = 6;

/** The third pane on a computer: the posts that wait for the person, next to whatever screen they're on. */
export default function UpNext({ brands, posts, route }: Pick<ScreenProps, "brands" | "posts"> & { route: Route }) {
  const at = (p: Post) => `${p.date ?? "9999"}${p.time ?? ""}`;
  const groups = [
    { title: "Up next", all: "#/publish", hide: route === "publish", empty: "Nothing is scheduled yet.",
      rows: posts.filter((p) => p.status === "scheduled").sort((a, b) => at(a).localeCompare(at(b))), href: () => "#/publish", sub: (p: Post) => [dayLabel(p.date), p.time].filter(Boolean).join(", ") },
    { title: "In edit", all: "#/edit", hide: route === "edit", empty: "Drafts you approve wait here.",
      rows: posts.filter((p) => p.status === "drafting").sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)), href: (p: Post) => `#/edit/${encodeURIComponent(p.id)}`, sub: (p: Post) => brands.find((b) => b.id === p.brandId)?.name ?? "" },
  ];
  return (
    <aside className="pane" aria-label="Waiting for you">
      {groups.filter((g) => !g.hide).map((g) => (
        <section key={g.title} className="stack">
          <h2>{g.title}</h2>
          {g.rows.length ? (
            <div className="card list">
              {g.rows.slice(0, LIMIT).map((p) => (
                <a key={p.id} className="item" href={g.href(p)}>
                  <Mono brand={brands.find((b) => b.id === p.brandId)} size={32} />
                  <span className="grow"><strong className="ellipsis">{p.title}</strong><span className="small muted ellipsis">{g.sub(p)}</span></span>
                </a>
              ))}
            </div>
          ) : <p className="small muted">{g.empty}</p>}
          {g.rows.length > LIMIT && <a className="small" href={g.all}>See all {g.rows.length}</a>}
        </section>
      ))}
    </aside>
  );
}
