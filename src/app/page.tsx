import Link from "next/link";
import AgentNetwork from "./AgentNetwork";

const steps = [
  { title: "Trade manually", description: "Select a market, set your size and review the order in your wallet.", href: "/app", link: "Open terminal" },
  { title: "Build a strategy", description: "Describe your rules in AI Studio, inspect signals and backtest your approach.", href: "/app?tab=ai", link: "Explore AI Studio" },
  { title: "Test without funds", description: "Run saved strategies with virtual capital and track simulated performance.", href: "/app?tab=paper", link: "Try paper trading" },
];

export default function Home() {
  return (
    <div className="ic-landing">
      <a className="ic-skip" href="#main">Skip to content</a>
      <header className="ic-landing-header">
        <nav className="ic-landing-nav" aria-label="Main navigation">
          <Link href="/" className="ic-wordmark" aria-label="InfoChain home">INFOCHAIN<span aria-hidden="true">.</span></Link>
          <div className="ic-landing-links">
            <Link href="/app" prefetch={false}>Trade</Link>
            <Link href="/app?tab=ai" prefetch={false}>AI Studio</Link>
            <a href="#infrastructure">Infrastructure</a>
            <a href="#guide">Guide</a>
          </div>
          <Link prefetch={false} href="/app" className="ic-action ic-action-small">Launch app <span aria-hidden="true" className="ic-arrow"/></Link>
        </nav>
      </header>

      <main id="main">
        <section className="ic-hero">
          <div className="ic-hero-inner">
            <div className="ic-network"><span aria-hidden="true"/> Arbitrum Sepolia · Testnet beta</div>
            <h1>Your strategy.<br/><span>In motion.</span></h1>
            <p>Build, test and trade your own strategies. AI research and onchain markets, in one terminal.</p>
            <div className="ic-hero-actions">
              <Link prefetch={false} href="/app" className="ic-action">Launch app <span aria-hidden="true" className="ic-arrow"/></Link>
              <a href="#guide" className="ic-action ic-action-secondary"><span aria-hidden="true" className="ic-play"/> Watch walkthrough</a>
            </div>
          </div>
          <div className="ic-agent-field">
            <AgentNetwork />
            <p className="sr-only">Conceptual illustration of the research, monitor and paper trading agents connected to InfoChain.</p>
          </div>
        </section>

        <section className="ic-infrastructure" id="infrastructure" aria-labelledby="infrastructure-title">
          <h2 id="infrastructure-title">Built with</h2>
          <div className="ic-stack">
            <div className="ic-stack-provider">
              <div className="ic-provider-name"><i className="ic-vercel-mark" aria-hidden="true"/>Vercel</div>
              <span>App hosting</span>
            </div>
            <div className="ic-stack-provider">
              <div className="ic-provider-name ic-gemini"><i className="ic-gemini-mark" aria-hidden="true"/>Gemini</div>
              <span>AI strategy research</span>
            </div>
            <div className="ic-stack-provider">
              <div className="ic-provider-name ic-gmx">GMX</div>
              <span>Market data &amp; testnet orders</span>
            </div>
          </div>
        </section>

        <section className="ic-guide" id="guide" aria-labelledby="guide-title">
          <div className="ic-section-heading">
            <div>
              <h2 id="guide-title">From first click to trade.</h2>
              <p>A quick walkthrough of the InfoChain terminal.</p>
            </div>
            <span className="ic-guide-meta">PRODUCT GUIDE / 1 MIN</span>
          </div>
          <div className="ic-video-shell">
            <video
              className="ic-guide-video"
              controls
              playsInline
              preload="metadata"
              poster="/guide/trading-poster.webp"
              aria-label="InfoChain testnet trading walkthrough"
            >
              <source src="/guide/trading-walkthrough.mp4" type="video/mp4"/>
              <track kind="captions" src="/guide/trading-walkthrough.vtt" srcLang="en" label="English" />
              Your browser does not support video. <a href="/guide/trading-walkthrough.mp4">Download the walkthrough.</a>
            </video>
          </div>
          <div className="ic-guide-note">
            <span>Illustrative testnet walkthrough · no orders submitted</span>
            <details>
              <summary>Read steps</summary>
              <ol>
                <li>Launch the app. Connect your wallet on Arbitrum Sepolia. Only approve requests you understand.</li>
                <li>In Trade, select a market and direction, then choose market or limit. Enter margin, leverage and any applicable price limits. Review the order, estimated liquidation and fees; missing prices or failed checks block submission.</li>
                <li>Confirm only the intended testnet transaction in your wallet. A confirmed request is not a fill. Check Positions, Open Orders and Trade History for execution and protection status. Manage positions from the workspace.</li>
                <li>For research, open AI Studio, compile and evaluate rules, then save them. Open Paper Trading from Trade to run a virtual strategy. AI and persistence are owner-pilot features; automated wallet execution remains disabled.</li>
              </ol>
            </details>
          </div>
        </section>

        <section className="ic-platform" aria-labelledby="platform-title">
          <h2 id="platform-title">One workspace.<br/>Three ways to explore.</h2>
          <div className="ic-platform-list">
            {steps.map(step => (
              <div className="ic-platform-row" key={step.href}>
                <div><h3>{step.title}</h3><p>{step.description}</p></div>
                <Link prefetch={false} href={step.href}>{step.link} <span aria-hidden="true" className="ic-arrow"/></Link>
              </div>
            ))}
          </div>
          <p className="ic-pilot-note">AI Studio and persistent paper trading are restricted to the preview owner pilot. No mainnet execution. Virtual results are not actual returns.</p>
        </section>
      </main>
      <footer className="ic-footer">
        <Link href="/" className="ic-wordmark">INFOCHAIN<span aria-hidden="true">.</span></Link>
        <span>Arbitrum Sepolia · Testnet only</span>
        <a href="#guide">Guide</a>
      </footer>
    </div>
  );
}
