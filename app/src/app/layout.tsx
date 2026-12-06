import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./styles.css";

export const metadata: Metadata = {
  title: "Repo Insights",
  description:
    "README widgets, verified-star estimates and GitHub traffic archives.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="top">
          <Link className="brand" href="/">
            <span className="mark" aria-hidden="true">
              ↗
            </span>{" "}
            Repo Insights
          </Link>
          <nav aria-label="Main navigation" className="actions">
            <Link href="/widgets">Widgets</Link>
            <Link href="/dashboard">Dashboard</Link>
          </nav>
        </header>
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
