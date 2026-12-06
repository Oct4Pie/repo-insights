import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './styles.css';

export const metadata: Metadata = { title: 'Repo Insights', description: 'Long-term GitHub traffic and activity for maintainers.' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>
    <a className="skip" href="#main">Skip to content</a>
    <header className="top"><a className="brand" href="/"><span className="mark" aria-hidden="true">↗</span> Repo Insights</a><a href="/dashboard">Dashboard</a></header>
    <main id="main">{children}</main>
  </body></html>;
}
