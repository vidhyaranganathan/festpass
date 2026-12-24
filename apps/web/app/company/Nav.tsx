"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import css from "./site.module.css";

const PAGES = [
  { href: "/company", icon: "👀", label: "Watch" },
  { href: "/company/compare", icon: "⚖️", label: "Compare" },
  { href: "/company/break", icon: "🐛", label: "Break it" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className={css.nav} aria-label="Pages">
      {PAGES.map((p) => (
        <Link key={p.href} href={p.href} aria-current={path === p.href ? "page" : undefined}>
          <span className="emoji" aria-hidden>
            {p.icon}
          </span>
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
