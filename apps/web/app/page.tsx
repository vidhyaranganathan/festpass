"use client";

import { useCallback, useEffect, useState } from "react";
import { ActivityFeed } from "./components/ActivityFeed";
import { FestivalMap, type Selection } from "./components/FestivalMap";
import { Legend } from "./components/Legend";
import { Panel } from "./components/Panel";
import { PlayerDock } from "./components/PlayerDock";
import { TopBar } from "./components/TopBar";
import { useWorld } from "./components/useWorld";

export default function Page() {
  const api = useWorld(42);
  const [selection, setSelection] = useState<Selection>(null);
  const joined = !!api.playerId;
  const [legendOpen, setLegendOpen] = useState(true);

  useEffect(() => {
    try {
      if (localStorage.getItem("festpass.legend") === "closed") setLegendOpen(false);
    } catch {}
  }, []);

  const setLegend = useCallback((open: boolean) => {
    setLegendOpen(open);
    try {
      localStorage.setItem("festpass.legend", open ? "open" : "closed");
    } catch {}
  }, []);

  const showHelp = useCallback(() => {
    setLegend(true);
    setSelection(null);
    requestAnimationFrame(() => document.getElementById("legend")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [setLegend]);

  return (
    <div className={`app${joined ? " joined" : ""}${selection ? " hasSheet" : ""}`}>
      <TopBar api={api} onHelp={showHelp} />
      <main className="layout">
        <div className="mapArea">
          <FestivalMap api={api} selection={selection} onSelect={setSelection} />
          <Legend open={legendOpen} onToggle={() => setLegend(!legendOpen)} />
        </div>
        <aside className="side">
          <PlayerDock api={api} onInspect={(id) => setSelection({ kind: "fan", id })} />
          <Panel api={api} selection={selection} onClose={() => setSelection(null)} />
        </aside>
        <div className="feedArea">
          <ActivityFeed
            items={api.feed}
            world={api.world}
            seed={api.seed}
            activeTrace={selection?.kind === "trace" ? selection.traceId : undefined}
            onOpen={(it) => it.traceId && setSelection({ kind: "trace", traceId: it.traceId, title: it.text, icon: it.icon })}
          />
          <footer className="footer">
            <a href="https://github.com/vidhyaranganathan/festpass" target="_blank" rel="noreferrer">
              Source on GitHub
            </a>
          </footer>
        </div>
      </main>
    </div>
  );
}
