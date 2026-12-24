import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "A company run by AI agents",
  description: "Seven agents, three offices, one goes rogue. See what gets through before and after its login is cancelled.",
};

export default function CompanyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
