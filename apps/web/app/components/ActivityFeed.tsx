"use client";

import { fmtClock } from "../lib/theme";
import type { FeedItem, World } from "./useWorld";

export function ActivityFeed({
  items,
  world,
  seed,
  activeTrace,
  onOpen,
}: {
  items: FeedItem[];
  world: World | null;
  seed: number;
  activeTrace?: string;
  onOpen: (item: FeedItem) => void;
}) {
  const download = () => {
    if (!world) return;
    const blob = new Blob([world.exportJsonl()], { type: "application/x-ndjson" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `festpass-seed${seed}-${Math.round(world.clock.now / 1000)}s.jsonl`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="feedCard" aria-label="Activity">
      <header className="feedHead">
        <div>
          <h2>Activity</h2>
          <p className="sub">Tap a line to see its trace.</p>
        </div>
        <button className="btn small" onClick={download}>
          ⬇ Download log (JSONL)
        </button>
      </header>
      <ol className="feed">
        {items.map((it) => {
          const Tag = it.traceId ? "button" : "div";
          return (
            <li key={it.id}>
              <Tag
                className={`feedRow tone-${it.tone}${it.traceId && it.traceId === activeTrace ? " active" : ""}`}
                {...(it.traceId ? { onClick: () => onOpen(it), type: "button" as const } : {})}
              >
                <span className="feedIcon">{it.icon}</span>
                <span className="feedText">{it.text}</span>
                <span className="tStamp">{fmtClock(it.t)}</span>
              </Tag>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
