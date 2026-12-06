import { demo } from '../lib/github';

export const dynamic = 'force-dynamic';
export default async function Home({searchParams}: {searchParams: Promise<{error?: string}>}) {
  const {error} = await searchParams;
  return <section className="hero">
    <div>
      <p className="eyebrow">GitHub analytics for maintainers</p>
      <h1>See how your<br/>repositories grow.</h1>
      <p className="intro">Archive GitHub traffic, track stars and downloads, and see how quickly contributors get a reply.</p>
      {error && <p role="alert">GitHub sign-in failed. Try again.</p>}
      <a className="button" href="/api/auth/start">Sign in with GitHub <span aria-hidden="true">↗</span></a>
      {demo() && <p className="hint">Local demo with sample data for Archify and ToolBridge.</p>}
    </div>
    <div className="hero-visual" aria-hidden="true">
      <div className="preview-header"><span>Repository traffic</span><span>Last 30 days</span></div>
      <div className="preview-chart">{[24,37,30,35,45,40,55,62,50,57,70,65,73,67,84,75,92,86].map((value,index) => <i key={index} style={{height: value + '%'}} />)}</div>
      <div className="preview-footer"><span>Archive daily</span><span>Compare periods</span><span>Share stats</span></div>
    </div>
  </section>;
}
