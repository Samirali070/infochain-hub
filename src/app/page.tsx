import Link from "next/link";
import CityScene from "./CityScene";
import PlatformMenu from "./PlatformMenu";
import "./bank-landing.css";

const steps = [
  { title: "Trade manually", description: "Select a market, set your size and review the order in your wallet.", href: "/app", link: "Open terminal" },
  { title: "Build a strategy", description: "Describe your rules in AI Studio, inspect signals and backtest your approach.", href: "/app?tab=ai", link: "Explore AI Studio" },
  { title: "Test without funds", description: "Run saved strategies with virtual capital and track simulated performance.", href: "/app?tab=paper", link: "Try paper trading" },
];

export default function Home() {
  return (
    <div className="bank-landing">
      <a className="ic-skip" href="#main">Skip to content</a>
      <main id="main">
        <section className="bank-hero" aria-labelledby="bank-hero-title">
          <CityScene />
          <header className="bank-header">
            <nav className="bank-nav" aria-label="Main navigation">
              <Link href="/" className="ic-wordmark" aria-label="InfoChain home">INFOCHAIN<span aria-hidden="true">.</span></Link>
              <div className="bank-nav-links">
                <PlatformMenu />
                <a href="#infrastructure">Infrastructure</a>
                <a href="#guide">Walkthrough</a>
              </div>
              <Link href="/app" prefetch={false} className="bank-button bank-header-cta">
                Launch terminal <span aria-hidden="true" className="ic-arrow" />
              </Link>
            </nav>
          </header>
          <div className="bank-hero-content">
            <div className="bank-network"><span aria-hidden="true"/> Arbitrum Sepolia · Testnet beta</div>
            <h1 id="bank-hero-title">A clearer view<br/><em>of markets.</em></h1>
            <p>Onchain trading, AI strategy research and paper trading. A single terminal, built around your decisions.</p>
            <div className="bank-actions">
              <Link href="/app" prefetch={false} className="bank-button">
                Launch terminal <span aria-hidden="true" className="ic-arrow" />
              </Link>
              <a href="#guide" className="bank-button bank-button-secondary"><span aria-hidden="true" className="bank-play"/> Watch walkthrough</a>
            </div>
          </div>
        </section>

        <section className="bank-infrastructure" id="infrastructure" aria-labelledby="infrastructure-title">
          <h2 id="infrastructure-title">Infrastructure behind InfoChain</h2>
          <div className="bank-stack">
            <div className="bank-stack-provider">
              <div className="bank-provider-name"><i className="ic-vercel-mark" aria-hidden="true"/>Vercel</div>
              <span>App hosting</span>
            </div>
            <div className="bank-stack-provider">
              <div className="bank-provider-name ic-gemini"><i className="ic-gemini-mark" aria-hidden="true"/>Gemini</div>
              <span>AI strategy research</span>
            </div>
            <div className="bank-stack-provider">
              <div className="bank-provider-name ic-gmx">GMX</div>
              <span>Market data &amp; testnet orders</span>
            </div>
          </div>
        </section>

        <section className="bank-guide" id="guide" aria-labelledby="guide-title">
          <div className="bank-section-heading">
            <div>
              <h2 id="guide-title">Meet your terminal.</h2>
              <p>A quick walkthrough of the InfoChain terminal.</p>
            </div>
            <span className="bank-guide-meta">PRODUCT GUIDE / 1 MIN</span>
          </div>
          <div className="bank-video-shell">
            <video
              className="bank-guide-video"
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
          <div className="bank-guide-note">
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

        <section className="bank-platform" aria-labelledby="platform-title">
          <h2 id="platform-title">One terminal.<br/><em>Three perspectives.</em></h2>
          <div className="bank-platform-list">
            {steps.map(step => (
              <div className="bank-platform-row" key={step.href}>
                <div><h3>{step.title}</h3><p>{step.description}</p></div>
                <Link prefetch={false} href={step.href}>{step.link} <span aria-hidden="true" className="ic-arrow"/></Link>
              </div>
            ))}
          </div>
          <p className="bank-pilot-note">AI Studio and persistent paper trading are restricted to the preview owner pilot. No mainnet execution. Virtual results are not actual returns.</p>
        </section>
      </main>
      <footer className="bank-footer">
        <Link href="/" className="ic-wordmark">INFOCHAIN<span aria-hidden="true">.</span></Link>
        <span>Arbitrum Sepolia · Testnet only</span>
        <a href="#guide">Guide</a>
      </footer>
    </div>
  );
}
