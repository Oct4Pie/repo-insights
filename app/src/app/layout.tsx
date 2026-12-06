import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import './styles.css';

export const metadata: Metadata = { title: 'Repo Insights', description: 'Long-term GitHub traffic and activity for maintainers.' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>
    <a className="skip" href="#main">Skip to content</a>
    <header className="top"><Link className="brand" href="/"><span className="mark" aria-hidden="true">↗</span> Repo Insights</Link><Link href="/dashboard">Dashboard</Link></header>
    <main id="main">{children}</main>
  </body></html>;
}
