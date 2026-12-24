import type { Metadata } from "next";
import { Nav } from "./Nav";
import css from "./site.module.css";

export const metadata: Metadata = {
  title: "A company run by AI agents",
  description: "Seven agents, three offices, one goes rogue. Watch what still gets through after its login is cancelled.",
};

export default function CompanyLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={css.site}>
      <Nav />
      <main className={css.main}>{children}</main>
    </div>
  );
}
