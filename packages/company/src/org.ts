// Who works here, and what each of them is allowed to touch.

import type { Office, Team, Tool } from "./contracts";

export const TEAM_TOOLS: Record<Team, Tool[]> = {
  support: ["tickets.read", "tickets.reply"],
  finance: ["refunds.pay", "payroll.read"],
  engineering: ["code.read", "deploy.run"],
  security: ["logins.cancel"],
};

export interface Employee {
  id: string;
  name: string;
  emoji: string;
  team: Team;
  office: Office;
}

/** The AI employees. */
export const EMPLOYEES: Employee[] = [
  { id: "mira", name: "Mira", emoji: "🦊", team: "support", office: "US" },
  { id: "theo", name: "Theo", emoji: "🐻", team: "support", office: "EU" },
  { id: "nadia", name: "Nadia", emoji: "🦉", team: "finance", office: "EU" },
  { id: "cole", name: "Cole", emoji: "🐧", team: "finance", office: "APAC" },
  { id: "juno", name: "Juno", emoji: "🐙", team: "engineering", office: "APAC" },
  { id: "ravi", name: "Ravi", emoji: "🐯", team: "engineering", office: "US" },
  { id: "vera", name: "Vera", emoji: "🐕", team: "security", office: "US" },
];
export const SECURITY = "vera";

/** The people the agents sometimes act for. */
export const HUMANS: { id: string; name: string; title: string; tools: Tool[] }[] = [
  { id: "dana", name: "Dana", title: "support lead", tools: ["tickets.read", "tickets.reply", "refunds.pay"] },
  { id: "omar", name: "Omar", title: "engineering lead", tools: ["tickets.read", "code.read", "deploy.run"] },
];

export const teamOf = (employee: string) => EMPLOYEES.find((e) => e.id === employee)?.team;
export const employeeTools = (employee: string): Tool[] => {
  const team = teamOf(employee);
  return team ? TEAM_TOOLS[team] : [];
};
export const humanTools = (human: string): Tool[] => HUMANS.find((h) => h.id === human)?.tools ?? [];
