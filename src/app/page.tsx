'use client';
import GmxPanel from './GmxPanel';
import TradeTicket from './TradeTicket';
import { closeAll } from './gmx';
import { saveChainLimits, setChainKill, readChain, chainAllows } from './chain';
// @ts-nocheck
import React, { useState, useEffect, useMemo, useCallback } from 'react';

// ============================================================================
// INFOCHAIN // Non-Custodial DeFi AI-Agent Hub (Tier 1.5 Prototype v2.5)
// Complete single-file React application combining:
//   1. Monochrome dusk skyline landing page (zero yellow/gold glow)
//   2. Swiss-terminal dark configuration workspace (#0A0C10, 1px borders)
//   3. Saved Agents Dashboard (replaces raw Hub prompt box) + Create Page
//   4. Spot (Uniswap v3 / CowSwap / 1inch / Curve) & Perp Leverage (GMX v2)
//   5. Live GMX v2 Arbitrum oracle ticker feed with safe offline fallback
//   6. Pluggable LLM intent parser (Local Sim / Gemini / OpenAI, RAM-only keys)
//   7. Real window.ethereum wallet connection + Arbitrum Sepolia switcher
//   8. Deterministic guardrails, Dual-Mode Kill Switch, Audit Log & SHIP tab
// ============================================================================

// --- Bilingual UI Strings (EN / DA) ---
const I18N = {
  en: {
    nav: {
      hub: 'HUB',
      create: 'CREATE',
      agents: 'AGENTS',
      guardrails: 'GUARDRAILS',
      audit: 'AUDIT LOG',
      ship: 'SHIP',
      faq: 'FAQ',
      connect: 'CONNECT WALLET',
      connected: 'CONNECTED',
      langToggle: 'DANSK'
    },
    hero: {
      eyebrow: 'NON-CUSTODIAL DEFI AUTOMATION & AI AGENTS',
      titleLine1: 'THE AI AGENT',
      titleLine2: 'LAYER FOR',
      titleLine3: 'DEFI',
      desc: 'Build, configure, and adopt automated trading agents directly from your own wallet. Enforce deterministic risk limits, route spot or isolated GMX v2 perps, and keep total control with a 1-click on-chain Kill Switch — without giving up custody, without hype.',
      ctaPrimary: 'LAUNCH COMMAND DECK →',
      ctaSecondary: 'ADOPT AGENTS →',
      trust: 'NON-CUSTODIAL SOFTWARE · 0% PERFORMANCE FEES · TIER 1.5 ARCHITECTURE'
    },
    preview: {
      deckTitle: 'ACTIVE AGENT DECK',
      deckSub: 'Selected saved agent profile',
      intentTitle: 'STRUCTURED INTENT READOUT',
      guardTitle: 'DETERMINISTIC GUARDRAILS',
      maxTrade: 'Max Trade Cap:',
      dailyCap: 'Daily Spending Cap:',
      maxLev: 'Max Leverage Cap:',
      killSwitch: 'KILL SWITCH: DISCONNECT ALL SESSION KEYS',
      killActive: 'SESSION KEYS REVOKED · AGENTS HALTED',
      creatorsTitle: 'ADOPT CREATOR AGENTS',
      adoptAction: 'Adopt →'
    },
    terminal: {
      versionTag: '[ v2.5 // AI AGENT HUB ]',
      commandTitle: 'COMMAND DECK // SAVED AGENTS DASHBOARD',
      createTitle: 'AGENT BUILDER // CREATE & SAVE PROFILES',
      newAgentBtn: '+ NEW AGENT',
      spotMode: 'SPOT SWAP // UNISWAP',
      perpMode: 'PERP LEVERAGE // GMX v2',
      askFirst: 'ASK FIRST',
      autoExec: 'AUTO-EXEC',
      parseAiBtn: 'PARSE WITH AI →',
      parsingAiBtn: 'PARSING...',
      pipelineTitle: 'INTENT PARSING PIPELINE',
      executeBtn: 'EXECUTE ON-CHAIN INTENT →',
      executeReviewBtn: 'REVIEW & EXECUTE →',
      guardTitle: 'DETERMINISTIC GUARDRAILS // ON-CHAIN POLICY',
      maxTradeLabel: 'MAX TRADE / COLLATERAL CAP',
      dailyCapLabel: 'DAILY VOLUME LIMIT',
      maxLevLabel: 'MAX LEVERAGE CAP (ISOLATED)',
      maxSlippageLabel: 'MAX SLIPPAGE CAP',
      mandatorySlLabel: 'MANDATORY STOP-LOSS',
      dexLabel: 'WHITELISTED ROUTERS',
      pairsLabel: 'ALLOWED SPOT PAIRS',
      softKill: 'SOFT KILL: REVOKE SESSION KEYS',
      hardKill: 'HARD KILL: CLOSE PERPS + REVOKE',
      reauthBtn: 'RE-AUTHORIZE SESSION KEYS',
      creatorsTitle: 'CREATOR AGENTS // FLAT-FEE TEMPLATES (0% PERFORMANCE FEES)',
      auditTitle: 'DECISION AUDIT LOG // EU AI ACT ART. 50 HYGIENE',
      shipTitle: 'EXPORT & DEPLOY // GITHUB, VERCEL, CLOUDFLARE & SUPABASE',
      aiNotice:
        'AI DISCLOSURE: Automation outputs are probabilistic and not financial advice. All execution is strictly validated by user-signed deterministic guardrails.'
    },
    faq: [
      {
        q: 'Does InfoChain ever hold my crypto?',
        a: 'No. Your wallet (or ERC-4337 smart account) keeps 100% custody of funds. Agents only receive scoped session-key permissions for whitelisted DEX routers and hard caps.'
      },
      {
        q: 'Why flat-fee creator templates instead of profit sharing?',
        a: 'Charging a percentage of trading profits looks like discretionary asset management under MiCA and securities frameworks. Licensing prompt templates for a flat fee keeps InfoChain cleanly in the software-tool lane.'
      },
      {
        q: 'What is the difference between Soft Kill and Hard Kill?',
        a: 'Soft Kill revokes active session keys immediately so agents cannot submit new trades, while leaving open GMX v2 positions untouched for manual management. Hard Kill simulates closing all open leveraged positions to USDC and revoking session keys.'
      },
      {
        q: 'Do GMX One-Click Subaccounts enforce max leverage and stop-loss?',
        a: 'Not natively on-chain—GMX subaccounts mainly limit expiry and action count. In production, pair them with ZeroDev Kernel v3.3 session-key policies or signed pre-execution checks before routing orders.'
      },
      {
        q: 'Is my LLM API key saved in the browser?',
        a: 'Never. Any Gemini or OpenAI test key entered here lives strictly in React RAM and is cleared on refresh. Before public launch, move calls to src/app/api/parse-intent/route.ts.'
      }
    ]
  },
  da: {
    nav: {
      hub: 'HUB',
      create: 'OPRET',
      agents: 'AGENTER',
      guardrails: 'GRÆNSER',
      audit: 'AUDIT LOG',
      ship: 'SHIP',
      faq: 'FAQ',
      connect: 'FORBIND WALLET',
      connected: 'FORBUNDET',
      langToggle: 'ENGLISH'
    },
    hero: {
      eyebrow: 'IKKE-KUSTODIEL DEFI-AUTOMATION & AI-AGENTER',
      titleLine1: 'AI-AGENT',
      titleLine2: 'LAGET TIL',
      titleLine3: 'DEFI',
      desc: 'Byg, konfigurer og adoptér automatiske handelsagenter direkte fra din egen wallet. Sæt hårde risikogrænser, kør spot eller isolerede GMX v2 perps, og behold fuld kontrol med en 1-kliks Kill Switch — uden at afgive kontrol og uden hype.',
      ctaPrimary: 'ÅBN COMMAND DECK →',
      ctaSecondary: 'ADOPTÉR AGENTER →',
      trust: 'IKKE-KUSTODIEL SOFTWARE · 0% PERFORMANCE-GEBYR · TIER 1.5 ARKITEKTUR'
    },
    preview: {
      deckTitle: 'AKTIV AGENT-PROFIL',
      deckSub: 'Valgt gemt agentprofil',
      intentTitle: 'STRUKTURERET INTENT VISNING',
      guardTitle: 'DETERMINISTISKE GRÆNSER',
      maxTrade: 'Maks. ordre / sikkerhed:',
      dailyCap: 'Dagligt forbruksloft:',
      maxLev: 'Maks. gearing:',
      killSwitch: 'KILL SWITCH: AFBRYD ALLE SESSION KEYS',
      killActive: 'SESSION KEYS TILBAGEKALDT · AGENTER STOPPET',
      creatorsTitle: 'ADOPTÉR CREATOR-AGENTER',
      adoptAction: 'Adoptér →'
    },
    terminal: {
      versionTag: '[ v2.5 // AI AGENT HUB ]',
      commandTitle: 'COMMAND DECK // GEMTE AGENTER',
      createTitle: 'AGENT-BYGGER // OPRET & GEM PROFILER',
      newAgentBtn: '+ NY AGENT',
      spotMode: 'SPOT SWAP // UNISWAP',
      perpMode: 'PERP GEARING // GMX v2',
      askFirst: 'SPØRG FØRST',
      autoExec: 'AUTO-EKSEKVER',
      parseAiBtn: 'PARS MED AI →',
      parsingAiBtn: 'PARSER...',
      pipelineTitle: 'INTENT PARSING PIPELINE',
      executeBtn: 'EKSEKVER ON-CHAIN INTENT →',
      executeReviewBtn: 'GENSE & EKSEKVER →',
      guardTitle: 'DETERMINISTISKE GRÆNSER // ON-CHAIN POLITIK',
      maxTradeLabel: 'MAKS. ORDRE / SIKKERHED',
      dailyCapLabel: 'DAGLIG VOLUMENGRÆNSE',
      maxLevLabel: 'MAKS. GEARING (ISOLERET)',
      maxSlippageLabel: 'MAKS. SLIPPAGE',
      mandatorySlLabel: 'TVUNGET STOP-LOSS',
      dexLabel: 'GODKENDTE ROUTERS',
      pairsLabel: 'TILLADTE SPOT-PAR',
      softKill: 'SOFT KILL: TILBAGEKALD SESSION KEYS',
      hardKill: 'HARD KILL: LUK PERPS + TILBAGEKALD',
      reauthBtn: 'GENAKTIVÉR SESSION KEYS',
      creatorsTitle: 'CREATOR-AGENTER // FAST-PRIS SKABELONER (0% PERFORMANCE-GEBYR)',
      auditTitle: 'BESLUTNINGS-LOG // EU AI ACT ART. 50 TRANSPARENS',
      shipTitle: 'EKSPORT & DRIFT // GITHUB, VERCEL, CLOUDFLARE & SUPABASE',
      aiNotice:
        'AI-OPLYSNING: Automatiserede forslag er probabilistiske og udgør ikke finansiel rådgivning. Alle ordrer valideres mod dine hårde on-chain grænser.'
    },
    faq: [
      {
        q: 'Opbevarer InfoChain nogensinde min krypto?',
        a: 'Nej. Din egen wallet (eller ERC-4337 smart account) beholder 100% ejerskab. Agenter får kun afgrænsede session-key rettigheder til godkendte DEX-routere og hårde lofter.'
      },
      {
        q: 'Hvorfor fast månedlig pris frem for andel af gevinst?',
        a: 'Performance-gebyrer ligner aktivforvaltning under MiCA. Ved at sælge prompt-skabeloner som fast softwarelicens forbliver InfoChain et simpelt softwareværktøj.'
      },
      {
        q: 'Hvad er forskellen på Soft Kill og Hard Kill?',
        a: 'Soft Kill tilbagekalder session keys øjeblikkeligt så ingen nye ordrer sendes, mens åbne GMX v2 positioner forbliver åbne. Hard Kill simulerer lukning af alle positioner til USDC og tilbagekaldelse af nøgler.'
      },
      {
        q: 'Håndhæver GMX subaccounts selv maks. gearing og stop-loss?',
        a: 'Ikke direkte on-chain—GMX subaccounts begrænser primært udløbstid og antal handlinger. I produktion kombineres de med ZeroDev Kernel v3.3 session keys.'
      },
      {
        q: 'Bliver min LLM API-nøgle gemt i browseren?',
        a: 'Aldrig. Eventuelle Gemini- eller OpenAI-nøgler ligger kun i RAM og slettes ved reload. Før lancering flyttes kaldene til src/app/api/parse-intent/route.ts.'
      }
    ]
  }
};

// --- Saved Agents Default Roster (replaces the old free-text Hub input) ---
const INITIAL_SAVED_AGENTS = [
  {
    id: 'agent-nordic-dip',
    name: 'Nordic Dip Buyer',
    category: 'Spot Dip Buyer',
    mode: 'spot',
    prompt:
      'Swap $350 USDC to ETH if price dips below $2,800, max slippage 0.5%, use Uniswap v3',
    bullets: [
      'Buys ETH with $350 USDC on dips below $2,800',
      'Routes strictly via Uniswap v3 (0.5% max slippage)',
      'Non-custodial spot swap — zero leverage risk'
    ]
  },
  {
    id: 'agent-delta-eth-3x',
    name: 'Delta ETH 3x',
    category: 'GMX Momentum',
    mode: 'perp',
    prompt:
      'Long ETH-USD 3x with $250 USDC collateral, stop loss $2,650 on GMX v2',
    bullets: [
      'Opens 3x isolated ETH-USD long ($750 notional)',
      'Posts $250 USDC collateral with hard SL at $2,650',
      'Auto-blocked if GMX v2 router is disabled'
    ]
  },
  {
    id: 'agent-btc-stacker',
    name: 'BTC Calm Stack',
    category: 'Spot Rebalancer',
    mode: 'spot',
    prompt: 'Rebalance $400 USDC into WBTC via CowSwap, max slippage 0.3%',
    bullets: [
      'Accumulates $400 WBTC using MEV-protected CowSwap',
      'Tight 0.3% slippage cap for low-impact fills',
      'Requires WBTC/USDC in allowed token pairs'
    ]
  },
  {
    id: 'agent-yolo-test',
    name: 'Risky 10x Tester',
    category: 'Guardrail Stress Test',
    mode: 'perp',
    prompt: 'Long ETH-USD 10x with $600 USDC collateral, no stop loss on GMX v2',
    bullets: [
      'Attempts 10x ETH-USD long with $600 USDC',
      'Intentionally omits stop-loss to test blockers',
      'Should stay BLOCKED under default Tier 1.5 limits'
    ]
  }
];

// --- Flat-Fee Creator Agent Templates Marketplace ---
const CREATOR_TEMPLATES = [
  {
    id: 'tpl-aegis-alpha',
    name: 'Aegis Alpha',
    code: 'AEGIS_ALPHA',
    creator: '@nordicquant',
    category: 'DEX Dip Buyer',
    mode: 'spot',
    price: '$15/mo',
    desc: 'Buys ETH on controlled spot dips using Uniswap v3 with tight 0.5% slippage guardrails.',
    recommendedCap: '$350 max · 0.5% slip',
    prompt:
      'Swap $350 USDC to ETH if price dips below $2,800, max slippage 0.5%, use Uniswap v3'
  },
  {
    id: 'tpl-trend-rider',
    name: 'TrendRider v2',
    code: 'TRENDRIDER_V2',
    creator: '@deltaflow',
    category: 'GMX v2 Momentum',
    mode: 'perp',
    price: '$20/mo',
    desc: 'Isolated 3x ETH-USD perpetual template on GMX v2 with mandatory stop-loss enforcement.',
    recommendedCap: '$250 col. · 3x max',
    prompt:
      'Long ETH-USD 3x with $250 USDC collateral, stop loss $2,650 on GMX v2'
  },
  {
    id: 'tpl-stable-yield',
    name: 'Stable Yield',
    code: 'STABLE_YIELD',
    creator: '@defimechanics',
    category: 'Spot Rebalancer',
    mode: 'spot',
    price: '$12/mo',
    desc: 'Rotates idle USDC into WBTC via MEV-protected CowSwap auctions with low slippage.',
    recommendedCap: '$400 max · 0.3% slip',
    prompt: 'Rebalance $400 USDC into WBTC via CowSwap, max slippage 0.3%'
  },
  {
    id: 'tpl-btc-sentinel',
    name: 'BTC Sentinel 2x',
    code: 'BTC_SENTINEL',
    creator: '@onchaincph',
    category: 'Conservative Perp',
    mode: 'perp',
    price: '$18/mo',
    desc: 'Low-leverage 2x BTC-USD isolated trend entry designed to stay comfortably below 5x limits.',
    recommendedCap: '$300 col. · 2x max',
    prompt:
      'Long BTC-USD 2x with $300 USDC collateral, stop loss $89,500 on GMX v2'
  },
  {
    id: 'tpl-link-breakout',
    name: 'LINK Breakout',
    code: 'LINK_BREAKOUT',
    creator: '@oraclewatch',
    category: 'Spot Trigger',
    mode: 'spot',
    price: '$10/mo',
    desc: 'Triggers a small LINK spot allocation via 1inch only when price breaks above $22.',
    recommendedCap: '$200 max · 0.6% slip',
    prompt:
      'Swap $200 USDC to LINK if price breaks above $22, max slippage 0.6%, use 1inch'
  }
];

// --- Persistence, Network & Protocol Constants ---
const STORAGE_KEY = 'infochain_hub_state_v2';
const LEGACY_STORAGE_KEY = 'infochain_hub_state_v1';

const ARBITRUM_SEPOLIA_CHAIN_ID = '0x66eee'; // 421614
const ARBITRUM_ONE_CHAIN_ID = '0xa4b1'; // 42161

const ALL_DEXS = ['UNISWAP V3', 'COWSWAP', '1INCH', 'CURVE', 'GMX V2'];
const ALL_PAIRS = ['ETH/USDC', 'WBTC/USDC', 'LINK/USDC', 'ARB/USDC'];

const GMX_FALLBACK_PRICES = {
  ETH: 2820,
  BTC: 94500,
  LINK: 21.4,
  ARB: 0.78
};

const GMX_TOKEN_DECIMALS = {
  ETH: 18,
  BTC: 8,
  LINK: 18,
  ARB: 18
};

const GMX_MARKET_LABELS = {
  'ETH-USD': 'ETH/USD [WETH-USDC]',
  'BTC-USD': 'BTC/USD [WBTC-USDC]',
  'LINK-USD': 'LINK/USD [LINK-USDC]',
  'ARB-USD': 'ARB/USD [ARB-USDC]'
};

const INITIAL_POSITIONS = [
  {
    id: 'pos-seed-eth',
    pair: 'ETH-USD',
    baseSymbol: 'ETH',
    side: 'LONG',
    collateralUsd: 250,
    leverage: 3,
    entryPrice: 2785,
    stopLoss: 2650,
    openedAt: '14:12:08',
    agentName: 'Delta ETH 3x'
  }
];

const INITIAL_LOGS = [
  {
    id: 'log-1',
    timestamp: '14:12:08',
    promptHash: '0x94a2...e1c8',
    modelId: 'local-regex-sim',
    intent:
      '[Delta ETH 3x] OPEN_PERP LONG ETH-USD 3x ($250, SL:2650) [GMX_V2]',
    status: 'PASSED',
    txHash: '0x71c4...492b'
  },
  {
    id: 'log-2',
    timestamp: '13:45:22',
    promptHash: '0x52f9...8b04',
    modelId: 'local-regex-sim',
    intent:
      '[Nordic Dip Buyer] SWAP $350 USDC → ETH (UNISWAP V3)',
    status: 'PASSED',
    txHash: '0x3a91...d01f'
  },
  {
    id: 'log-3',
    timestamp: '12:18:55',
    promptHash: '0x11d0...a43c',
    modelId: 'local-regex-sim',
    intent:
      '[Risky 10x Tester] OPEN_PERP LONG ETH-USD 10x ($600, SL:NONE) [GMX_V2]',
    status: 'BLOCKED [EXCEEDS_MAX_TRADE_CAP]',
    txHash: '—'
  }
];

const HOSTING_OPTIONS = [
  {
    id: 'vercel',
    name: 'Vercel (Recommended Start)',
    cost: '$0 Hobby (Testnet) · $20/mo Pro (Paid Users)',
    bestFor: 'Fastest Next.js GitHub deploy + serverless /api/parse-intent route',
    note: 'Hobby prohibits commercial paid subscriptions; upgrade to Pro before charging $15–$20/mo.'
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers / Pages',
    cost: '$0 Free · $5/mo Workers Paid',
    bestFor: 'Scaling traffic, $0 bandwidth egress & strict edge geo-blocking for perps',
    note: 'Strong long-term pick once you have live leverage users across jurisdictions.'
  },
  {
    id: 'supabase',
    name: 'Supabase (Database)',
    cost: '$0 Free Tier (500MB Postgres)',
    bestFor: 'Replacing localStorage with tamper-evident EU AI Act audit logs & templates',
    note: 'Enable Row-Level Security (RLS) keyed to the verified wallet address (SIWE).'
  }
];

const SHIP_COMMANDS = [
  {
    id: 'cmd-scaffold',
    label: '1. SCAFFOLD NEXT.JS + TAILWIND PROJECT',
    note: 'Creates a fresh App Router repo ready for GitHub and Vercel.',
    cmd: 'npx create-next-app@latest infochain-hub --typescript --tailwind --eslint --app --src-dir && cd infochain-hub'
  },
  {
    id: 'cmd-deps',
    label: '2. INSTALL GMX v2 SDK & WALLET STACK',
    note: 'Add official GMX API SDK plus viem/wagmi for real Arbitrum Sepolia signing.',
    cmd: 'npm install @gmx-io/sdk viem wagmi @tanstack/react-query'
  },
  {
    id: 'cmd-git',
    label: '3. PUSH TO PRIVATE GITHUB REPOSITORY',
    note: 'Copy AegisAgentHub.jsx into src/app/page.tsx (add "use client"; on line 1), and call clearSubaccount() on wallet change.',
    cmd: 'git init && git add . && git commit -m "feat: infochain v2.5 + saved agents + gmx v2 preview" && git branch -M main && git remote add origin https://github.com/YOUR_USERNAME/infochain-hub.git && git push -u origin main'
  },
  {
    id: 'cmd-vercel',
    label: '4. DEPLOY VIA VERCEL CLI (OR CONNECT GITHUB)',
    note: 'Set GEMINI_API_KEY in Vercel Environment Variables before testing live AI parsing.',
    cmd: 'npx vercel --prod'
  }
];

const REPO_STARTER_FILES = [
  {
    id: 'api-route',
    path: 'src/app/api/parse-intent/route.ts',
    note: 'Server-side proxy so GEMINI_API_KEY never touches the user browser.',
    code: [
      "import { NextResponse } from 'next/server';",
      '',
      'export async function POST(req: Request) {',
      '  const { prompt, mode } = await req.json();',
      '  const apiKey = process.env.GEMINI_API_KEY;',
      '  if (!apiKey) {',
      "    return NextResponse.json({ error: 'Missing GEMINI_API_KEY' }, { status: 500 });",
      '  }',
      '',
      '  const schema =',
      "    mode === 'perp'",
      '      ? \'{"action":"OPEN_PERP","pair":"ETH-USD","side":"LONG"|"SHORT","collateral_usdc":number,"leverage":number,"stop_loss":number|null,"margin_mode":"ISOLATED","route":"GMX_V2"}\'',
      '      : \'{"action":"SWAP"|"REBALANCE","params":{"input_token":"USDC","output_token":"ETH","pair":"ETH/USDC","amount_usd":number,"target_price":string,"max_slippage_pct":number,"route":"UNISWAP V3"|"COWSWAP"|"1INCH"|"CURVE"}}\';',
      '',
      '  const res = await fetch(',
      '    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,',
      '    {',
      "      method: 'POST',",
      "      headers: { 'Content-Type': 'application/json' },",
      '      body: JSON.stringify({',
      '        systemInstruction: {',
      '          parts: [{ text: `Return ONLY valid JSON matching: ${schema}` }]',
      '        },',
      "        contents: [{ role: 'user', parts: [{ text: String(prompt || '') }] }],",
      "        generationConfig: { temperature: 0, responseMimeType: 'application/json' }",
      '      })',
      '    }',
      '  );',
      '',
      '  const data = await res.json();',
      '  if (!res.ok) {',
      "    return NextResponse.json({ error: data?.error?.message || 'LLM request failed' }, { status: res.status });",
      '  }',
      '  try {',
      '    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";',
      '    return NextResponse.json(JSON.parse(raw));',
      '  } catch {',
      "    return NextResponse.json({ error: 'Model returned invalid JSON' }, { status: 502 });",
      '  }',
      '}'
    ].join('\n')
  },
  {
    id: 'env-file',
    path: '.env.local.example',
    note: 'Never commit your real .env.local file to GitHub.',
    code: [
      '# Server-only LLM key (never prefix with NEXT_PUBLIC_)',
      'GEMINI_API_KEY=your_gemini_api_key_here',
      '',
      '# Chain configuration (start on Arbitrum Sepolia: 421614)',
      'NEXT_PUBLIC_CHAIN_ID=421614',
      'NEXT_PUBLIC_ARBITRUM_RPC=https://sepolia-rollup.arbitrum.io/rpc',
      '',
      '# Optional: ZeroDev / Supabase / Sanctions Screening',
      'NEXT_PUBLIC_ZERODEV_PROJECT_ID=',
      'NEXT_PUBLIC_SUPABASE_URL=',
      'SUPABASE_SERVICE_ROLE_KEY='
    ].join('\n')
  },
  {
    id: 'middleware',
    path: 'src/middleware.ts',
    note: 'Lightweight front-end geoblock shield for perpetual leverage routes.',
    code: [
      "import { NextResponse } from 'next/server';",
      "import type { NextRequest } from 'next/server';",
      '',
      "const BLOCKED_COUNTRIES = new Set(['US', 'KP', 'IR', 'SY', 'CU', 'RU']);",
      '',
      'export function middleware(req: NextRequest) {',
      "  const country = req.headers.get('x-vercel-ip-country') || req.headers.get('cf-ipcountry') || '';",
      '  if (country && BLOCKED_COUNTRIES.has(country.toUpperCase())) {',
      "    return new NextResponse('Service unavailable in your jurisdiction.', { status: 451 });",
      '  }',
      '  return NextResponse.next();',
      '}',
      '',
      "export const config = { matcher: ['/api/:path*'] };"
    ].join('\n')
  }
];

// --- Utility Helpers ---
const parseNumber = (val, fallback = 0) => {
  if (val === null || val === undefined || val === '') return fallback;
  const cleaned = String(val).replace(/[$,\s%]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
};

const formatCleanNumber = (num) => {
  if (!Number.isFinite(num)) return '0';
  if (num >= 1000) return Math.round(num).toLocaleString('en-US');
  if (num >= 10) return Number(num.toFixed(2)).toString();
  return Number(num.toFixed(4)).toString();
};

const formatUsd = (num, decimals = 2) => {
  if (!Number.isFinite(num)) return '$0.00';
  return `$${num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;
};

const formatAddress = (addr) => {
  if (!addr || addr.length < 10) return addr || '';
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
};

// Target-safe BigInt wei->ETH formatting (avoids literal `n` syntax issues on older targets)
const formatHexWeiToEth = (hex) => {
  try {
    if (!hex || hex === '0x') return '0.0000';
    const wei = BigInt(hex);
    const divisor = BigInt('1000000000000000000');
    const fracDivisor = BigInt('100000000000000');
    const whole = wei / divisor;
    const frac = ((wei % divisor) / fracDivisor).toString().padStart(4, '0');
    return `${whole.toString()}.${frac}`;
  } catch {
    return null;
  }
};

const mockHash = (input) => {
  let h = 2166136261;
  const str = String(input || '');
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hex = (h >>> 0).toString(16).padStart(8, '0');
  return `0x${hex.slice(0, 4)}...${hex.slice(4, 8)}`;
};

const nowTime = () => {
  try {
    return new Date().toLocaleTimeString('en-GB', { hour12: false });
  } catch {
    return '00:00:00';
  }
};

const loadPersistedState = () => {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

const copyTextToClipboard = async (text) => {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to textarea copy for restricted iframes
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
};

// Offline deterministic regex intent simulator ($0 Local Simulator mode)
const parsePrompt = (promptText, mode, livePrices = GMX_FALLBACK_PRICES) => {
  const text = String(promptText || '');
  const lower = text.toLowerCase();

  if (mode === 'perp') {
    const side = /\bshort\b/i.test(text) ? 'SHORT' : 'LONG';
    let pair = 'ETH-USD';
    if (/\b(btc|wbtc)\b/i.test(text)) pair = 'BTC-USD';
    else if (/\blink\b/i.test(text)) pair = 'LINK-USD';
    else if (/\barb\b/i.test(text)) pair = 'ARB-USD';

    const levMatch = text.match(/(\d+(?:\.\d+)?)\s*x\b/i);
    const leverage = levMatch ? Math.max(1, parseNumber(levMatch[1], 3)) : 3;

    const noStopLoss = /\b(?:no|without|ingen)\s+(?:stop[\s-]*loss|sl)\b/i.test(text);
    const slMatch = text.match(/(?:stop[\s-]*loss|sl)\s*(?:at|:)?\s*\$?([\d,]+(?:\.\d+)?)/i);
    const stop_loss = noStopLoss ? null : slMatch ? parseNumber(slMatch[1], null) : null;

    // Remove stop-loss clause before extracting collateral USD so SL price is not misread
    const withoutSl = text.replace(
      /(?:stop[\s-]*loss|sl)\s*(?:at|:)?\s*\$?[\d,]+(?:\.\d+)?/gi,
      ''
    );
    const collMatch =
      withoutSl.match(/\$\s*([\d,]+(?:\.\d+)?)/) ||
      withoutSl.match(/([\d,]+(?:\.\d+)?)\s*(?:usdc|usd)\b/i);
    const collateral_usdc = collMatch ? parseNumber(collMatch[1], 250) : 250;

    return {
      action: 'OPEN_PERP',
      pair,
      side,
      collateral_usdc,
      leverage,
      stop_loss,
      margin_mode: 'ISOLATED',
      route: 'GMX_V2'
    };
  }

  // Spot mode parsing
  const action = /\brebalance\b/i.test(text) ? 'REBALANCE' : 'SWAP';

  let outputToken = 'ETH';
  if (/\bwbtc\b/i.test(text) || /\bbtc\b/i.test(text)) outputToken = 'WBTC';
  else if (/\blink\b/i.test(text)) outputToken = 'LINK';
  else if (/\barb\b/i.test(text)) outputToken = 'ARB';

  let route = 'UNISWAP V3';
  if (lower.includes('cowswap') || lower.includes('cow swap')) route = 'COWSWAP';
  else if (lower.includes('1inch')) route = '1INCH';
  else if (lower.includes('curve')) route = 'CURVE';

  const targetMatch = text.match(/(below|under|above|over)\s*\$?\s*([\d,]+(?:\.\d+)?)/i);
  const target_price = targetMatch
    ? `${/^(above|over)$/i.test(targetMatch[1]) ? '>' : '<'} $${targetMatch[2]} USD`
    : 'MARKET';

  const slipMatch = text.match(/slippage\s*([\d.]+)\s*%?/i);
  const max_slippage_pct = slipMatch ? parseNumber(slipMatch[1], 0.5) : 0.5;

  // Strip target price clause before parsing trade dollar amount
  const withoutTarget = text.replace(
    /(?:below|under|above|over)\s*\$?\s*[\d,]+(?:\.\d+)?/gi,
    ''
  );

  let amount_usd = 350;
  const usdMatch = withoutTarget.match(/\$\s*([\d,]+(?:\.\d+)?)/);
  const qtyMatch = withoutTarget.match(
    /\b(?:buy|swap|sell)\s+([\d.]+)\s*(eth|wbtc|btc|link|arb)\b/i
  );

  if (usdMatch) {
    amount_usd = parseNumber(usdMatch[1], 350);
  } else if (qtyMatch) {
    const qty = parseNumber(qtyMatch[1], 0.1);
    const sym = qtyMatch[2].toUpperCase();
    const oracleKey = sym === 'WBTC' ? 'BTC' : sym;
    const price = livePrices?.[oracleKey] ?? GMX_FALLBACK_PRICES[oracleKey] ?? 2800;
    amount_usd = Math.round(qty * price);
  }

  return {
    action,
    params: {
      input_token: 'USDC',
      output_token: outputToken,
      pair: `${outputToken}/USDC`,
      amount_usd,
      target_price,
      max_slippage_pct,
      route
    }
  };
};

// Normalize live LLM JSON output strictly to the deterministic guardrail schema
const normalizeIntent = (raw, mode) => {
  const toPositiveNum = (v, fallback) => {
    if (v === null || v === undefined || v === '') return fallback;
    const cleaned = typeof v === 'string' ? v.replace(/[$,\s%]/g, '') : v;
    const n = Number(cleaned);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };

  if (mode === 'perp') {
    const pairRaw = String(raw?.pair || 'ETH-USD').toUpperCase();
    const pair = pairRaw.includes('-') ? pairRaw : `${pairRaw.replace('/USDC', '')}-USD`;
    const side = String(raw?.side || 'LONG').toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG';
    const slNum =
      raw?.stop_loss === null || raw?.stop_loss === undefined || raw?.stop_loss === ''
        ? null
        : toPositiveNum(raw.stop_loss, null);

    return {
      action: 'OPEN_PERP',
      pair,
      side,
      collateral_usdc: toPositiveNum(raw?.collateral_usdc, 250),
      leverage: Math.max(1, toPositiveNum(raw?.leverage, 3)),
      stop_loss: slNum && slNum > 0 ? slNum : null,
      margin_mode: 'ISOLATED',
      route: 'GMX_V2'
    };
  }

  const p = raw?.params && typeof raw.params === 'object' ? raw.params : raw || {};
  const inputToken = String(p.input_token || 'USDC').toUpperCase();
  const outputToken = String(p.output_token || 'ETH').toUpperCase();
  const pair = p.pair
    ? String(p.pair).toUpperCase()
    : inputToken === 'USDC'
    ? `${outputToken}/USDC`
    : `${inputToken}/${outputToken}`;

  return {
    action: String(raw?.action || 'SWAP').toUpperCase() === 'REBALANCE' ? 'REBALANCE' : 'SWAP',
    params: {
      input_token: inputToken,
      output_token: outputToken,
      pair,
      amount_usd: toPositiveNum(p.amount_usd, 350),
      target_price: String(p.target_price || 'MARKET'),
      max_slippage_pct: toPositiveNum(p.max_slippage_pct, 0.5),
      route: String(p.route || 'UNISWAP V3').toUpperCase()
    }
  };
};

// Build natural-language rules from the Agent Creation page quick-parameter controls
const buildPromptFromConfig = (cfg) => {
  if (cfg.mode === 'perp') {
    const sideWord = cfg.side === 'SHORT' ? 'Short' : 'Long';
    const basePair = cfg.pair.includes('-')
      ? cfg.pair
      : `${cfg.pair.split('/')[0].replace('WBTC', 'BTC')}-USD`;
    const slPart =
      cfg.useStopLoss && Number(cfg.stopLoss) > 0
        ? `stop loss $${Number(cfg.stopLoss).toLocaleString('en-US')}`
        : 'no stop loss';
    return `${sideWord} ${basePair} ${cfg.leverage}x with $${cfg.amount} USDC collateral, ${slPart} on GMX v2`;
  }

  const outToken = cfg.pair.split('/')[0] || 'ETH';
  const condPart =
    cfg.condType === 'below' && Number(cfg.condPrice) > 0
      ? ` if price dips below $${Number(cfg.condPrice).toLocaleString('en-US')}`
      : cfg.condType === 'above' && Number(cfg.condPrice) > 0
      ? ` if price breaks above $${Number(cfg.condPrice).toLocaleString('en-US')}`
      : '';
  const verb = cfg.dex === 'COWSWAP' ? 'Rebalance' : 'Swap';
  const dexDisplay =
    cfg.dex === 'UNISWAP V3' ? 'Uniswap v3' : cfg.dex === 'COWSWAP' ? 'CowSwap' : cfg.dex;
  return `${verb} $${cfg.amount} USDC to ${outToken}${condPart}, max slippage ${Number(cfg.slippage).toFixed(1)}%, use ${dexDisplay}`;
};

// Auto-generate crisp dashboard bullet points from parsed agent intent
const buildAutoBullets = (mode, intent) => {
  if (mode === 'perp') {
    const notional = Math.round((intent.collateral_usdc || 0) * (intent.leverage || 1));
    return [
      `${intent.side === 'SHORT' ? 'Shorts' : 'Longs'} ${intent.pair} at ${intent.leverage}x isolated ($${notional.toLocaleString('en-US')} size)`,
      `Posts $${intent.collateral_usdc} USDC collateral via GMX v2`,
      intent.stop_loss
        ? `Enforces hard stop-loss at $${Number(intent.stop_loss).toLocaleString('en-US')}`
        : 'No stop-loss configured (blocked if Mandatory SL is on)'
    ];
  }
  const p = intent.params || {};
  return [
    `${intent.action === 'REBALANCE' ? 'Rebalances' : 'Swaps'} $${p.amount_usd ?? 0} USDC → ${p.output_token || 'ETH'}`,
    `Trigger: ${p.target_price || 'MARKET'} · Max slippage ${p.max_slippage_pct ?? 0.5}%`,
    `Routes exclusively through ${p.route || 'UNISWAP V3'}`
  ];
};

// Minimal inline SVG Danish flag icon (avoids external image dependencies)
const DanishFlag = () => (
  <svg width="16" height="11" viewBox="0 0 16 11" className="shrink-0" aria-hidden="true">
    <rect width="16" height="11" fill="#C8102E" />
    <rect x="4.5" width="2" height="11" fill="#FFFFFF" />
    <rect y="4.5" width="16" height="2" fill="#FFFFFF" />
  </svg>
);

// Minimal inline SVG UK/EN label flag icon
const EnglishFlag = () => (
  <svg width="16" height="11" viewBox="0 0 16 11" className="shrink-0" aria-hidden="true">
    <rect width="16" height="11" fill="#1E293B" />
    <path d="M0 0 L16 11 M16 0 L0 11" stroke="#CBD5E1" strokeWidth="1.4" />
    <rect x="6.5" width="3" height="11" fill="#E2E8F0" />
    <rect y="4" width="16" height="3" fill="#E2E8F0" />
    <rect x="7.2" width="1.6" height="11" fill="#94A3B8" />
    <rect y="4.7" width="16" height="1.6" fill="#94A3B8" />
  </svg>
);

// Atmospheric monochrome skyline background built purely in inline SVG + CSS (zero yellow/gold glow)
const MonochromeSkylineBackdrop = () => (
  <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#090b0f]">
    {/* Dusk sky gradient: charcoal to slate mist */}
    <div
      className="absolute inset-0"
      style={{
        background:
          'linear-gradient(180deg, #0b0e14 0%, #171c24 38%, #262c35 66%, #0c0f14 100%)'
      }}
    />
    {/* Subtle cool cloud haze (strictly monochrome slate, no warm/yellow tones) */}
    <div
      className="absolute inset-0 opacity-60"
      style={{
        background:
          'radial-gradient(ellipse 75% 40% at 50% 42%, rgba(148,163,184,0.16) 0%, rgba(15,19,26,0) 70%)'
      }}
    />
    {/* Architectural skyline silhouettes */}
    <svg
      viewBox="0 0 1440 720"
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-0 h-full w-full opacity-95"
      aria-hidden="true"
    >
      {/* Distant low-contrast ridge towers */}
      <g fill="#12161d">
        <rect x="0" y="420" width="90" height="300" />
        <rect x="95" y="370" width="75" height="350" />
        <rect x="190" y="410" width="110" height="310" />
        <rect x="330" y="350" width="85" height="370" />
        <rect x="440" y="400" width="120" height="320" />
        <rect x="590" y="360" width="95" height="360" />
        <rect x="740" y="385" width="100" height="335" />
        <rect x="860" y="310" width="120" height="410" />
        <rect x="1080" y="355" width="110" height="365" />
        <rect x="1210" y="395" width="95" height="325" />
        <rect x="1320" y="340" width="120" height="380" />
      </g>

      {/* Midground towers + Empire-inspired spire on the right */}
      <g fill="#0c0f15" stroke="#2a313c" strokeWidth="1" strokeOpacity="0.35">
        <rect x="30" y="460" width="125" height="260" />
        <rect x="175" y="430" width="92" height="290" />
        <rect x="295" y="475" width="135" height="245" />
        <rect x="470" y="440" width="100" height="280" />
        <rect x="615" y="465" width="110" height="255" />
        <rect x="770" y="420" width="88" height="300" />
        {/* Stepped landmark skyscraper */}
        <rect x="975" y="360" width="90" height="360" />
        <rect x="990" y="295" width="60" height="65" />
        <rect x="1004" y="245" width="32" height="50" />
        <rect x="1014" y="205" width="12" height="40" />
        <rect x="1019" y="135" width="2" height="70" fill="#64748b" stroke="none" />
        <rect x="1140" y="430" width="105" height="290" />
        <rect x="1275" y="410" width="130" height="310" />
      </g>

      {/* Crisp minimal window specks (cool white/slate only) */}
      <g fill="#cbd5e1" fillOpacity="0.24">
        <rect x="1000" y="310" width="4" height="3" />
        <rect x="1014" y="310" width="4" height="3" />
        <rect x="1028" y="310" width="4" height="3" />
        <rect x="1000" y="328" width="4" height="3" />
        <rect x="1028" y="328" width="4" height="3" />
        <rect x="992" y="385" width="5" height="3" />
        <rect x="1012" y="385" width="5" height="3" />
        <rect x="1032" y="385" width="5" height="3" />
        <rect x="1002" y="412" width="5" height="3" />
        <rect x="1024" y="412" width="5" height="3" />
        <rect x="1044" y="412" width="5" height="3" />
        <rect x="786" y="445" width="4" height="3" />
        <rect x="802" y="445" width="4" height="3" />
        <rect x="818" y="468" width="4" height="3" />
        <rect x="1162" y="458" width="4" height="3" />
        <rect x="1184" y="458" width="4" height="3" />
        <rect x="1202" y="485" width="4" height="3" />
        <rect x="1302" y="442" width="5" height="3" />
        <rect x="1328" y="465" width="5" height="3" />
        <rect x="492" y="465" width="4" height="3" />
        <rect x="516" y="492" width="4" height="3" />
        <rect x="195" y="456" width="4" height="3" />
        <rect x="218" y="482" width="4" height="3" />
      </g>

      {/* Dark foreground vignette buildings */}
      <g fill="#080a0e">
        <rect x="0" y="575" width="210" height="145" />
        <rect x="220" y="600" width="180" height="120" />
        <rect x="530" y="610" width="260" height="110" />
        <rect x="880" y="585" width="240" height="135" />
        <rect x="1200" y="570" width="240" height="150" />
      </g>
    </svg>
    {/* Subtle charcoal readability overlay */}
    <div className="absolute inset-0 bg-gradient-to-r from-[#080a0e]/85 via-[#090b0f]/55 to-[#080a0e]/75" />
    <div className="absolute inset-0 bg-gradient-to-t from-[#080a0e] via-transparent to-[#080a0e]/60" />
  </div>
);

// ============================================================================
// MAIN APPLICATION COMPONENT
// ============================================================================
function TradingViewChart({ symbol }) {
  const ref = React.useRef(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    box.innerHTML = '';
    const widget = document.createElement('div');
    widget.className = 'tradingview-widget-container__widget';
    widget.style.height = '100%';
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true, symbol, interval: '60', timezone: 'Europe/Copenhagen',
      theme: 'dark', style: '1', locale: 'en', backgroundColor: '#0d1015', gridColor: '#27272a'
    });
    box.append(widget, script);
    return () => { box.innerHTML = ''; };
  }, [symbol]);
  return <div className="h-[520px] w-full"><div ref={ref} className="tradingview-widget-container h-full w-full" /></div>;
}

export default function App() {
  const persisted = useMemo(() => loadPersistedState(), []);

  // Navigation & Language
  const [view, setView] = useState('landing'); // 'landing' | 'terminal'
  const [activeTab, setActiveTab] = useState('hub'); // 'hub' | 'create' | 'agents' | 'guardrails' | 'audit' | 'ship'
  const [lang, setLang] = useState('en');
  const [faqOpen, setFaqOpen] = useState(false);
  const [dockTab, setDockTab] = useState('agents');
  const [sideTab, setSideTab] = useState('trade');
  const t = I18N[lang];

  // Saved Agents Roster (replaces the old raw Hub text input)
  const initialAgents =
    Array.isArray(persisted?.savedAgents) && persisted.savedAgents.length > 0
      ? persisted.savedAgents
      : INITIAL_SAVED_AGENTS;
  const [savedAgents, setSavedAgents] = useState(initialAgents);
  const [selectedAgentId, setSelectedAgentId] = useState(() => {
    const persistedId = persisted?.selectedAgentId;
    return initialAgents.some((a) => a.id === persistedId) ? persistedId : initialAgents[0].id;
  });
  const [hubAgentFilter, setHubAgentFilter] = useState('all'); // 'all' | 'spot' | 'perp'

  // Wallet & Safety State (real window.ethereum with automatic demo fallback)
  const hasInjectedWallet = typeof window !== 'undefined' && Boolean(window.ethereum);
  const [walletConnected, setWalletConnected] = useState(false);
  const [walletAddress, setWalletAddress] = useState('');
  const [walletMode, setWalletMode] = useState(null); // 'injected' | 'demo' | null
  const [walletChainId, setWalletChainId] = useState('');
  const [walletBalanceEth, setWalletBalanceEth] = useState(null);
  const [killSwitchRevoked, setKillSwitchRevoked] = useState(false);
  const [openPositions, setOpenPositions] = useState(
    Array.isArray(persisted?.openPositions) ? persisted.openPositions : INITIAL_POSITIONS
  );
  const [executionMode, setExecutionMode] = useState('ask'); // 'ask' | 'auto'
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);

  // Deterministic Guardrails State (persisted to localStorage)
  const [maxTradeCap, setMaxTradeCap] = useState(
    Number.isFinite(Number(persisted?.maxTradeCap)) ? Number(persisted.maxTradeCap) : 500
  );
  const [dailyCap, setDailyCap] = useState(
    Number.isFinite(Number(persisted?.dailyCap)) ? Number(persisted.dailyCap) : 2000
  );
  const [dailySpent, setDailySpent] = useState(
    Number.isFinite(Number(persisted?.dailySpent)) ? Number(persisted.dailySpent) : 350
  );
  const [maxLeverageCap, setMaxLeverageCap] = useState(
    Number.isFinite(Number(persisted?.maxLeverageCap)) ? Number(persisted.maxLeverageCap) : 5
  );
  const [maxSlippageCap, setMaxSlippageCap] = useState(
    Number.isFinite(Number(persisted?.maxSlippageCap)) ? Number(persisted.maxSlippageCap) : 1.0
  );
  const [mandatoryStopLoss, setMandatoryStopLoss] = useState(persisted?.mandatoryStopLoss ?? true);
  const [enabledDexs, setEnabledDexs] = useState(
    Array.isArray(persisted?.enabledDexs)
      ? persisted.enabledDexs
      : ['UNISWAP V3', 'COWSWAP', '1INCH', 'GMX V2']
  );
  const [allowedPairs, setAllowedPairs] = useState(
    Array.isArray(persisted?.allowedPairs)
      ? persisted.allowedPairs
      : ['ETH/USDC', 'WBTC/USDC', 'LINK/USDC']
  );

  // GMX v2 Order Mode & Live Oracle Price Feed
  const [gmxOrderMode, setGmxOrderMode] = useState('express'); // 'express' | 'classic'
  const [gmxPrices, setGmxPrices] = useState(GMX_FALLBACK_PRICES);
  const [oracleStatus, setOracleStatus] = useState('fallback'); // 'loading' | 'live' | 'fallback'
  const [oracleUpdatedAt, setOracleUpdatedAt] = useState(null);

  // Live LLM Intent Engine State (API key stays strictly in RAM; never saved)
  const [llmProvider, setLlmProvider] = useState('local'); // 'local' | 'gemini' | 'openai'
  const [llmModel, setLlmModel] = useState('gemini-3.5-flash-lite');
  const [llmApiKey, setLlmApiKey] = useState('');
  const [llmIntentOverride, setLlmIntentOverride] = useState(null);
  const [llmLoading, setLlmLoading] = useState(false);
  const [llmError, setLlmError] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [agentFilter, setAgentFilter] = useState('all'); // 'all' | 'spot' | 'perp'
  const [customTemplates, setCustomTemplates] = useState(
    Array.isArray(persisted?.customTemplates) ? persisted.customTemplates : []
  );

  // Dedicated Agent Creation Page State (`create` tab)
  const [editingAgentId, setEditingAgentId] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [draftCategory, setDraftCategory] = useState('Custom Strategy');
  const [draftMode, setDraftMode] = useState('spot');
  const [draftPrompt, setDraftPrompt] = useState(
    'Swap $300 USDC to ETH if price dips below $2,750, max slippage 0.5%, use Uniswap v3'
  );
  const [draftBullets, setDraftBullets] = useState([
    'Accumulates $300 ETH on dips below $2,750',
    'Enforces 0.5% max slippage on Uniswap v3'
  ]);
  const [draftBulletInput, setDraftBulletInput] = useState('');
  const [draftPublishTpl, setDraftPublishTpl] = useState(false);
  const [draftTplPrice, setDraftTplPrice] = useState('$15/mo');
  const [qbPair, setQbPair] = useState('ETH/USDC');
  const [qbSide, setQbSide] = useState('LONG');
  const [qbAmount, setQbAmount] = useState(300);
  const [qbLeverage, setQbLeverage] = useState(3);
  const [qbSlippage, setQbSlippage] = useState(0.5);
  const [qbDex, setQbDex] = useState('UNISWAP V3');
  const [qbCondType, setQbCondType] = useState('below'); // 'market' | 'below' | 'above'
  const [qbCondPrice, setQbCondPrice] = useState(2750);
  const [qbUseStopLoss, setQbUseStopLoss] = useState(true);
  const [qbStopLoss, setQbStopLoss] = useState(2600);

  // Audit Log Filters & SHIP Snippet Selection
  const [auditFilter, setAuditFilter] = useState('ALL'); // 'ALL' | 'PASSED' | 'BLOCKED' | 'KILLS'
  const [auditQuery, setAuditQuery] = useState('');
  const [activeSnippetId, setActiveSnippetId] = useState('api-route');
  const [showSdkPayload, setShowSdkPayload] = useState(false);

  // Audit & Toast State
  const [auditLogs, setAuditLogs] = useState(
    Array.isArray(persisted?.auditLogs) && persisted.auditLogs.length > 0
      ? persisted.auditLogs
      : INITIAL_LOGS
  );
  const [toast, setToast] = useState(null);

  const notify = useCallback((message, tone = 'neutral') => {
    setToast({ message, tone, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(timer);
  }, [toast]);

  // On-chain truth: what the contract has actually saved
  const [chainState, setChainState] = useState(null);
  const [chainPending, setChainPending] = useState(false);
  const refreshChain = useCallback(async (syncSliders = false) => {
    if (!walletAddress) {
      setChainState(null);
      return;
    }
    try {
      const next = await readChain(walletAddress);
      setChainState(next);
      setKillSwitchRevoked(next.killed);
      if (syncSliders && next.maxTrade > 0) {
        setMaxTradeCap(next.maxTrade);
        setMaxLeverageCap(next.maxLev);
      }
    } catch {
      setChainState(null);
      notify('Could not read your contract.', 'red');
    }
  }, [walletAddress, notify]);

  useEffect(() => {
    refreshChain(true);
  }, [refreshChain]);

  // Reconnect silently on reload if the wallet already approved this site
  useEffect(() => {
    if (!window.ethereum) return;
    (async () => {
      try {
        const [addr] = await window.ethereum.request({ method: 'eth_accounts' });
        if (!addr) return;
        setWalletChainId(await window.ethereum.request({ method: 'eth_chainId' }));
        setWalletAddress(addr);
        setWalletMode('injected');
        setWalletConnected(true);
      } catch {
        // stay disconnected
      }
    })();
  }, []);

  const chainLabel = chainPending
    ? 'WAITING FOR CONFIRMATION...'
    : chainState
    ? `ON-CHAIN: ${chainState.killed ? 'STOPPED' : 'NOT STOPPED'} · MAX $${chainState.maxTrade} · ${chainState.maxLev}x`
    : 'ON-CHAIN: connect wallet to read';

  // Derived active agent, mode, and prompt instructions
  const activeAgent = useMemo(
    () =>
      savedAgents.find((a) => a.id === selectedAgentId) ||
      savedAgents[0] ||
      INITIAL_SAVED_AGENTS[0],
    [savedAgents, selectedAgentId]
  );
  const commandMode = activeAgent?.mode === 'perp' ? 'perp' : 'spot';
  const prompt = activeAgent?.prompt || '';

  // Read-only GMX v2 Arbitrum oracle ticker feed with graceful fallback
  const refreshOraclePrices = useCallback(async () => {
    if (typeof fetch === 'undefined') return;
    setOracleStatus('loading');
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
    try {
      const res = await fetch('https://arbitrum-api.gmxinfra.io/prices/tickers', {
        signal: controller?.signal
      });
      if (!res.ok) throw new Error('Oracle HTTP error');
      const rows = await res.json();
      if (!Array.isArray(rows)) throw new Error('Unexpected oracle format');
      const next = { ...GMX_FALLBACK_PRICES };
      rows.forEach((row) => {
        const sym = String(row?.tokenSymbol || '').toUpperCase();
        const key = sym === 'WBTC' ? 'BTC' : sym === 'WETH' ? 'ETH' : sym;
        if (!(key in GMX_TOKEN_DECIMALS)) return;
        const decimals = GMX_TOKEN_DECIMALS[key];
        const scale = Math.pow(10, 30 - decimals);
        const minP = Number(row?.minPrice);
        const maxP = Number(row?.maxPrice);
        const mid =
          Number.isFinite(minP) && Number.isFinite(maxP) && minP > 0 && maxP > 0
            ? (minP + maxP) / 2 / scale
            : Number.isFinite(minP) && minP > 0
            ? minP / scale
            : NaN;
        if (Number.isFinite(mid) && mid > 0) {
          next[key] = mid;
        }
      });
      setGmxPrices(next);
      setOracleStatus('live');
      setOracleUpdatedAt(nowTime());
    } catch {
      setOracleStatus('fallback');
      setOracleUpdatedAt(nowTime());
    } finally {
      if (timer) clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    refreshOraclePrices();
  }, [refreshOraclePrices]);

  // Persist non-sensitive workspace state (never stores LLM API keys)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          savedAgents,
          selectedAgentId,
          maxTradeCap,
          dailyCap,
          dailySpent,
          maxLeverageCap,
          maxSlippageCap,
          mandatoryStopLoss,
          enabledDexs,
          allowedPairs,
          auditLogs: auditLogs.slice(0, 100),
          openPositions,
          customTemplates
        })
      );
    } catch {
      // Ignore sandbox storage quotas or restricted browsing errors
    }
  }, [
    savedAgents,
    selectedAgentId,
    maxTradeCap,
    dailyCap,
    dailySpent,
    maxLeverageCap,
    maxSlippageCap,
    mandatoryStopLoss,
    enabledDexs,
    allowedPairs,
    auditLogs,
    openPositions,
    customTemplates
  ]);

  // Sync live browser wallet when user switches accounts or networks in MetaMask/Rabby
  useEffect(() => {
    if (walletMode !== 'injected' || typeof window === 'undefined' || !window.ethereum?.on) {
      return undefined;
    }

    const onAccountsChanged = async (accounts) => {
      const nextAddr = accounts?.[0];
      if (!nextAddr) {
        setWalletConnected(false);
        setWalletAddress('');
        setWalletMode(null);
        setWalletChainId('');
        setWalletBalanceEth(null);
        notify('Wallet disconnected in extension.');
        return;
      }
      setWalletAddress(nextAddr);
      try {
        const hexBal = await window.ethereum.request({
          method: 'eth_getBalance',
          params: [nextAddr, 'latest']
        });
        setWalletBalanceEth(formatHexWeiToEth(hexBal));
      } catch {
        setWalletBalanceEth(null);
      }
      notify(`Switched wallet: ${formatAddress(nextAddr)}`);
    };

    const onChainChanged = (nextChainId) => {
      setWalletChainId(String(nextChainId || ''));
      notify(`Network changed: ${nextChainId}`);
    };

    window.ethereum.on('accountsChanged', onAccountsChanged);
    window.ethereum.on('chainChanged', onChainChanged);
    return () => {
      if (window.ethereum?.removeListener) {
        window.ethereum.removeListener('accountsChanged', onAccountsChanged);
        window.ethereum.removeListener('chainChanged', onChainChanged);
      }
    };
  }, [walletMode, notify]);

  // Real-time JSON parsing & deterministic policy validation (reusable per agent card)
  const evaluateIntentPolicy = useCallback(
    (intent, mode) => {
      const reasons = [];
      if (killSwitchRevoked) reasons.push('SESSION_KEY_REVOKED');

      if (mode === 'perp') {
        const collateral = intent.collateral_usdc ?? 0;
        const leverage = intent.leverage ?? 1;
        const pair = intent.pair || 'ETH-USD';
        const baseSymbol = pair.split('-')[0] || 'ETH';
        const markPrice = gmxPrices[baseSymbol] ?? GMX_FALLBACK_PRICES[baseSymbol] ?? 2800;
        const isLong = intent.side !== 'SHORT';
        const sl = intent.stop_loss;
        const hasSl = sl !== null && sl !== undefined && Number(sl) > 0;
        const slSideValid = !hasSl || (isLong ? Number(sl) < markPrice : Number(sl) > markPrice);

        if (collateral > maxTradeCap) reasons.push('EXCEEDS_MAX_TRADE_CAP');
        if (dailySpent + collateral > dailyCap) reasons.push('EXCEEDS_DAILY_CAP');
        if (leverage > maxLeverageCap) reasons.push('EXCEEDS_MAX_LEVERAGE_CAP');
        if (mandatoryStopLoss && !hasSl) reasons.push('MISSING_STOP_LOSS');
        if (mandatoryStopLoss && hasSl && !slSideValid) reasons.push('INVALID_STOP_LOSS_SIDE');
        if (!enabledDexs.includes('GMX V2')) reasons.push('GMX_V2_DISABLED');
      } else {
        const p = intent.params || {
          amount_usd: 0,
          route: 'UNISWAP V3',
          pair: 'ETH/USDC',
          max_slippage_pct: 0.5
        };
        if (p.amount_usd > maxTradeCap) reasons.push('EXCEEDS_MAX_TRADE_CAP');
        if (dailySpent + p.amount_usd > dailyCap) reasons.push('EXCEEDS_DAILY_CAP');
        if ((p.max_slippage_pct ?? 0) > maxSlippageCap) reasons.push('EXCEEDS_MAX_SLIPPAGE');
        if (!enabledDexs.includes(p.route)) reasons.push('DEX_NOT_WHITELISTED');
        if (!allowedPairs.includes(p.pair)) reasons.push('PAIR_NOT_ALLOWED');
      }

      const passed = reasons.length === 0;
      return {
        passed,
        reasons,
        label: killSwitchRevoked
          ? 'REVOKED [KILL SWITCH ACTIVE]'
          : passed
          ? 'PASSED [WITHIN LIMITS]'
          : `BLOCKED [${reasons[0]}]`
      };
    },
    [
      killSwitchRevoked,
      gmxPrices,
      maxTradeCap,
      dailySpent,
      dailyCap,
      maxLeverageCap,
      maxSlippageCap,
      mandatoryStopLoss,
      enabledDexs,
      allowedPairs
    ]
  );

  const parsedIntent = useMemo(
    () => parsePrompt(prompt, commandMode, gmxPrices),
    [prompt, commandMode, gmxPrices]
  );
  const effectiveIntent = llmIntentOverride || parsedIntent;
  const activeModelId =
    llmProvider === 'local'
      ? 'local-regex-sim'
      : llmIntentOverride
      ? llmModel
      : `${llmModel}-preview`;

  const policyEvaluation = useMemo(
    () => evaluateIntentPolicy(effectiveIntent, commandMode),
    [evaluateIntentPolicy, effectiveIntent, commandMode]
  );

  // Live preview for the dedicated Create / Edit Agent page
  const draftParsedIntent = useMemo(
    () => parsePrompt(draftPrompt, draftMode, gmxPrices),
    [draftPrompt, draftMode, gmxPrices]
  );
  const draftPolicyEval = useMemo(
    () => evaluateIntentPolicy(draftParsedIntent, draftMode),
    [evaluateIntentPolicy, draftParsedIntent, draftMode]
  );

  // Filter saved agents shown on the Hub mini-dashboard
  const visibleHubAgents = useMemo(() => {
    if (hubAgentFilter === 'all') return savedAgents;
    return savedAgents.filter((a) => a.mode === hubAgentFilter);
  }, [savedAgents, hubAgentFilter]);

  // Live Spot Swap output estimate using the read-only oracle feed
  const spotQuote = useMemo(() => {
    if (commandMode !== 'spot') return null;
    const p = effectiveIntent.params || {};
    const outRaw = String(p.output_token || 'ETH').toUpperCase();
    const key = outRaw === 'WBTC' ? 'BTC' : outRaw;
    const unitPrice = key === 'USDC' ? 1 : gmxPrices[key] ?? GMX_FALLBACK_PRICES[key] ?? 2800;
    const amountUsd = Number(p.amount_usd) || 0;
    const slippagePct = Number(p.max_slippage_pct) || 0.5;
    const estOut = unitPrice > 0 ? amountUsd / unitPrice : 0;
    const minOut = estOut * Math.max(0, 1 - slippagePct / 100);
    return { outRaw, unitPrice, amountUsd, slippagePct, estOut, minOut };
  }, [commandMode, effectiveIntent, gmxPrices]);

  // Live GMX v2 Perpetual order & liquidation preview
  const gmxPreview = useMemo(() => {
    if (commandMode !== 'perp') return null;
    const pair = effectiveIntent.pair || 'ETH-USD';
    const baseSymbol = pair.split('-')[0] || 'ETH';
    const markPrice = gmxPrices[baseSymbol] ?? GMX_FALLBACK_PRICES[baseSymbol] ?? 2800;
    const isLong = effectiveIntent.side !== 'SHORT';
    const collateralUsd = Number(effectiveIntent.collateral_usdc) || 0;
    const leverage = Math.max(1, Number(effectiveIntent.leverage) || 1);
    const sizeDeltaUsd = collateralUsd * leverage;

    // Simplified isolated-margin liquidation price (~0.6% maintenance/fee buffer; none for 1x long)
    const estLiqPrice =
      leverage <= 1 && isLong
        ? 0
        : isLong
        ? markPrice * Math.max(0, 1 - 1 / leverage + 0.006)
        : markPrice * (1 + 1 / leverage - 0.006);

    const sl = effectiveIntent.stop_loss;
    const hasSl = sl !== null && sl !== undefined && Number(sl) > 0;
    const slSideValid = !hasSl || (isLong ? Number(sl) < markPrice : Number(sl) > markPrice);
    const slDistancePct =
      hasSl && markPrice > 0 ? ((Number(sl) - markPrice) / markPrice) * 100 : null;
    const suggestedSl = isLong ? markPrice * 0.95 : markPrice * 1.05;

    const sdkPayload = {
      sdk: 'GmxApiSdk (@gmx-io/sdk/v2) · chainId: 42161 (421614 testnet)',
      method: 'api.prepareOrder',
      params: {
        mode: gmxOrderMode,
        market: GMX_MARKET_LABELS[pair] || `${pair} [USDC]`,
        orderType: 'MarketIncrease',
        direction: isLong ? 'long' : 'short',
        collateralToken: 'USDC',
        collateralUsd,
        sizeDeltaUsd: Number(sizeDeltaUsd.toFixed(2)),
        slippageBps: Math.round(maxSlippageCap * 100),
        attachedStopLoss: hasSl ? Number(sl) : 'MISSING',
        estKeeperFee: '~0.00025 ETH'
      },
      killSwitchCall: 'SubaccountRouter.removeSubaccount(subaccountAddress)'
    };

    return {
      pair,
      baseSymbol,
      markPrice,
      isLong,
      collateralUsd,
      leverage,
      sizeDeltaUsd,
      estLiqPrice,
      sl,
      hasSl,
      slSideValid,
      slDistancePct,
      suggestedSl,
      sdkPayload
    };
  }, [commandMode, effectiveIntent, gmxPrices, gmxOrderMode, maxSlippageCap]);

  // Open GMX v2 positions with real-time oracle PnL & ROE
  const positionsWithPnl = useMemo(() => {
    return openPositions.map((pos) => {
      const markPrice = gmxPrices[pos.baseSymbol] ?? pos.entryPrice;
      const sizeDeltaUsd = pos.collateralUsd * pos.leverage;
      const deltaPct = pos.entryPrice > 0 ? (markPrice - pos.entryPrice) / pos.entryPrice : 0;
      const pnlUsd = pos.side === 'LONG' ? sizeDeltaUsd * deltaPct : sizeDeltaUsd * -deltaPct;
      const roePct = pos.collateralUsd > 0 ? (pnlUsd / pos.collateralUsd) * 100 : 0;
      const liqPrice =
        pos.leverage <= 1 && pos.side === 'LONG'
          ? 0
          : pos.side === 'LONG'
          ? pos.entryPrice * Math.max(0, 1 - 1 / pos.leverage + 0.006)
          : pos.entryPrice * (1 + 1 / pos.leverage - 0.006);
      const isLiq = liqPrice > 0 && (pos.side === 'LONG' ? markPrice <= liqPrice : markPrice >= liqPrice);
      return { ...pos, markPrice, sizeDeltaUsd, liqPrice, isLiq,
        pnlUsd: isLiq ? -pos.collateralUsd : pnlUsd, roePct: isLiq ? -100 : roePct };
    });
  }, [openPositions, gmxPrices]);

  const totalUnrealizedPnl = useMemo(
    () => positionsWithPnl.reduce((acc, p) => acc + p.pnlUsd, 0),
    [positionsWithPnl]
  );

  // Filtered audit logs
  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditFilter === 'PASSED' && log.status !== 'PASSED') return false;
      if (auditFilter === 'BLOCKED' && !String(log.status).startsWith('BLOCKED')) return false;
      if (
        auditFilter === 'KILLS' &&
        !String(log.status).includes('KILL') &&
        !String(log.status).includes('REVOKED') &&
        !String(log.intent).includes('KILL') &&
        !String(log.intent).includes('CLOSE_PERP') &&
        !String(log.intent).includes('REAUTH')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(log.intent).toLowerCase().includes(q) ||
        String(log.modelId).toLowerCase().includes(q) ||
        String(log.status).toLowerCase().includes(q) ||
        String(log.promptHash).toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditFilter, auditQuery]);

  // Combined templates (user-created + marketplace)
  const allTemplates = useMemo(
    () => [...customTemplates, ...CREATOR_TEMPLATES],
    [customTemplates]
  );
  const visibleTemplates = useMemo(() => {
    if (agentFilter === 'all') return allTemplates;
    return allTemplates.filter((tpl) => tpl.mode === agentFilter);
  }, [allTemplates, agentFilter]);

  // --- Handlers: Saved Agents CRUD & Builder ---
  const handleSelectAgent = (agent) => {
    setSelectedAgentId(agent.id);
    setLlmIntentOverride(null);
    setLlmError(null);
    notify(`Active agent: ${agent.name} (${agent.mode === 'perp' ? 'GMX v2' : 'Spot'})`);
  };

  const handleOpenCreatePage = (defaultMode = 'spot') => {
    setEditingAgentId(null);
    setDraftName('');
    setDraftCategory(defaultMode === 'perp' ? 'GMX Perp Agent' : 'Spot Strategy');
    setDraftMode(defaultMode);
    setDraftPublishTpl(false);
    setDraftTplPrice('$15/mo');
    setDraftBulletInput('');

    if (defaultMode === 'perp') {
      const nextSl = Math.round((gmxPrices.ETH || 2800) * 0.95);
      setQbPair('ETH-USD');
      setQbSide('LONG');
      setQbAmount(250);
      setQbLeverage(3);
      setQbUseStopLoss(true);
      setQbStopLoss(nextSl);
      setDraftPrompt(
        `Long ETH-USD 3x with $250 USDC collateral, stop loss $${nextSl.toLocaleString('en-US')} on GMX v2`
      );
      setDraftBullets([
        'Opens 3x isolated ETH-USD long ($750 notional)',
        `Uses $250 USDC collateral with hard SL at $${nextSl.toLocaleString('en-US')}`,
        'Enforces GMX v2 whitelist and kill switch'
      ]);
    } else {
      const nextTarget = Math.round((gmxPrices.ETH || 2800) * 0.96);
      setQbPair('ETH/USDC');
      setQbAmount(300);
      setQbSlippage(0.5);
      setQbDex('UNISWAP V3');
      setQbCondType('below');
      setQbCondPrice(nextTarget);
      setDraftPrompt(
        `Swap $300 USDC to ETH if price dips below $${nextTarget.toLocaleString('en-US')}, max slippage 0.5%, use Uniswap v3`
      );
      setDraftBullets([
        `Accumulates $300 ETH on dips below $${nextTarget.toLocaleString('en-US')}`,
        'Enforces 0.5% max slippage on Uniswap v3'
      ]);
    }
    setView('terminal');
    setActiveTab('create');
  };

  const handleEditAgent = (agent) => {
    const parsed = parsePrompt(agent.prompt, agent.mode, gmxPrices);
    setEditingAgentId(agent.id);
    setDraftName(agent.name);
    setDraftCategory(agent.category || 'Custom Strategy');
    setDraftMode(agent.mode);
    setDraftPrompt(agent.prompt);
    setDraftBullets(Array.isArray(agent.bullets) ? [...agent.bullets] : []);
    setDraftBulletInput('');
    setDraftPublishTpl(false);

    if (agent.mode === 'perp') {
      setQbPair(parsed.pair || 'ETH-USD');
      setQbSide(parsed.side === 'SHORT' ? 'SHORT' : 'LONG');
      setQbAmount(parsed.collateral_usdc || 250);
      setQbLeverage(Math.min(10, Math.max(1, parsed.leverage || 3)));
      setQbUseStopLoss(Boolean(parsed.stop_loss));
      setQbStopLoss(parsed.stop_loss || Math.round((gmxPrices.ETH || 2800) * 0.95));
    } else {
      const p = parsed.params || {};
      setQbPair(p.pair || 'ETH/USDC');
      setQbAmount(p.amount_usd || 300);
      setQbSlippage(p.max_slippage_pct || 0.5);
      setQbDex(ALL_DEXS.includes(p.route) && p.route !== 'GMX V2' ? p.route : 'UNISWAP V3');
      if (String(p.target_price || '').startsWith('>')) {
        setQbCondType('above');
        setQbCondPrice(parseNumber(String(p.target_price).replace(/[^0-9.]/g, ''), 2800));
      } else if (String(p.target_price || '').startsWith('<')) {
        setQbCondType('below');
        setQbCondPrice(parseNumber(String(p.target_price).replace(/[^0-9.]/g, ''), 2750));
      } else {
        setQbCondType('market');
      }
    }

    setView('terminal');
    setActiveTab('create');
  };

  const handleDuplicateAgent = (agent) => {
    const copy = {
      ...agent,
      id: `agent-${Date.now()}`,
      name: `${agent.name} Copy`,
      bullets: [...(agent.bullets || [])]
    };
    setSavedAgents((prev) => [copy, ...prev]);
    setSelectedAgentId(copy.id);
    notify(`Duplicated "${agent.name}" → "${copy.name}".`, 'emerald');
  };

  const handleDeleteSavedAgent = (agentId) => {
    if (savedAgents.length <= 1) {
      notify('Keep at least one agent in your Hub — edit it or create another first.', 'red');
      return;
    }
    const target = savedAgents.find((a) => a.id === agentId);
    const remaining = savedAgents.filter((a) => a.id !== agentId);
    setSavedAgents(remaining);
    if (selectedAgentId === agentId) {
      setSelectedAgentId(remaining[0].id);
      setLlmIntentOverride(null);
    }
    if (editingAgentId === agentId) setEditingAgentId(null);
    notify(`Deleted agent "${target?.name || 'profile'}".`);
  };

  const handleDraftModeToggle = (nextMode) => {
    setDraftMode(nextMode);
    if (nextMode === 'perp') {
      const pair = 'ETH-USD';
      const nextSl = Math.round((gmxPrices.ETH || 2800) * 0.95);
      setQbPair(pair);
      setQbSide('LONG');
      setQbLeverage(3);
      setQbUseStopLoss(true);
      setQbStopLoss(nextSl);
      setDraftPrompt(
        buildPromptFromConfig({
          mode: 'perp',
          pair,
          side: 'LONG',
          amount: qbAmount,
          leverage: 3,
          useStopLoss: true,
          stopLoss: nextSl
        })
      );
    } else {
      const pair = 'ETH/USDC';
      const target = Math.round((gmxPrices.ETH || 2800) * 0.96);
      setQbPair(pair);
      setQbDex('UNISWAP V3');
      setQbCondType('below');
      setQbCondPrice(target);
      setDraftPrompt(
        buildPromptFromConfig({
          mode: 'spot',
          pair,
          amount: qbAmount,
          slippage: qbSlippage,
          dex: 'UNISWAP V3',
          condType: 'below',
          condPrice: target
        })
      );
    }
  };

  const handleApplyQuickParams = () => {
    const nextPrompt = buildPromptFromConfig({
      mode: draftMode,
      pair: qbPair,
      side: qbSide,
      amount: qbAmount,
      leverage: qbLeverage,
      slippage: qbSlippage,
      dex: qbDex,
      condType: qbCondType,
      condPrice: qbCondPrice,
      useStopLoss: qbUseStopLoss,
      stopLoss: qbStopLoss
    });
    const parsed = parsePrompt(nextPrompt, draftMode, gmxPrices);
    setDraftPrompt(nextPrompt);
    setDraftBullets(buildAutoBullets(draftMode, parsed));
    notify('Applied structured parameters & updated bullet points.', 'emerald');
  };

  const handleAddDraftBullet = () => {
    const clean = draftBulletInput.trim();
    if (!clean) return;
    setDraftBullets((prev) => [...prev, clean]);
    setDraftBulletInput('');
  };

  const handleUpdateDraftBullet = (idx, value) => {
    setDraftBullets((prev) => prev.map((b, i) => (i === idx ? value : b)));
  };

  const handleRemoveDraftBullet = (idx) => {
    setDraftBullets((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveAgent = (e) => {
    e.preventDefault();
    const cleanName = draftName.trim();
    if (!cleanName) {
      notify('Give your agent a name before saving.', 'red');
      return;
    }
    const cleanPrompt = draftPrompt.trim();
    if (!cleanPrompt) {
      notify('Add rule instructions or click "Apply Parameters" first.', 'red');
      return;
    }
    const cleanedBullets = draftBullets.map((b) => b.trim()).filter(Boolean);
    const finalBullets =
      cleanedBullets.length > 0 ? cleanedBullets : buildAutoBullets(draftMode, draftParsedIntent);

    const agentId = editingAgentId || `agent-${Date.now()}`;
    const agentObj = {
      id: agentId,
      name: cleanName,
      category: draftCategory.trim() || (draftMode === 'perp' ? 'GMX Perp' : 'Spot Agent'),
      mode: draftMode,
      prompt: cleanPrompt,
      bullets: finalBullets
    };

    if (editingAgentId) {
      setSavedAgents((prev) => prev.map((a) => (a.id === editingAgentId ? agentObj : a)));
      notify(`Updated agent "${cleanName}".`, 'emerald');
    } else {
      setSavedAgents((prev) => [agentObj, ...prev]);
      notify(`Saved new agent "${cleanName}" to your Hub dashboard.`, 'emerald');
    }

    if (draftPublishTpl) {
      const tpl = {
        id: `custom-${Date.now()}`,
        name: cleanName,
        code: cleanName
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '_')
          .slice(0, 14),
        creator: walletConnected ? formatAddress(walletAddress) : '@you',
        category: agentObj.category,
        mode: draftMode,
        price: draftTplPrice.trim() || '$0/mo',
        desc: finalBullets.join(' · '),
        recommendedCap:
          draftMode === 'perp'
            ? `$${draftParsedIntent.collateral_usdc || 250} col. · ${draftParsedIntent.leverage || 3}x max`
            : `$${draftParsedIntent.params?.amount_usd || 300} max · ${draftParsedIntent.params?.max_slippage_pct || 0.5}% slip`,
        prompt: cleanPrompt,
        isCustom: true
      };
      setCustomTemplates((prev) => [tpl, ...prev]);
    }

    setSelectedAgentId(agentId);
    setEditingAgentId(null);
    setLlmIntentOverride(null);
    setLlmError(null);
    setHubAgentFilter('all');
    setActiveTab('hub');
  };

  // --- Handlers: Wallet & Network ---
  const handleConnectWallet = async () => {
    if (walletConnected) {
      setWalletConnected(false);
      setWalletAddress('');
      setWalletMode(null);
      setWalletChainId('');
      setWalletBalanceEth(null);
      notify('Disconnected wallet.');
      return;
    }

    if (typeof window !== 'undefined' && window.ethereum) {
      try {
        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        const addr = accounts?.[0];
        if (!addr) throw new Error('No account returned.');
        const chainId = await window.ethereum.request({ method: 'eth_chainId' });
        let ethBal = null;
        try {
          const hexBal = await window.ethereum.request({
            method: 'eth_getBalance',
            params: [addr, 'latest']
          });
          ethBal = formatHexWeiToEth(hexBal);
        } catch {
          ethBal = null;
        }
        setWalletConnected(true);
        setWalletAddress(addr);
        setWalletMode('injected');
        setWalletChainId(String(chainId || ''));
        setWalletBalanceEth(ethBal);
        notify(`Connected browser wallet ${formatAddress(addr)}`, 'emerald');
        return;
      } catch (err) {
        notify(
          err?.code === 4001
            ? 'Wallet connection rejected — staying offline.'
            : 'Could not connect the wallet.'
        );
        return;
      }
    }

    notify('No wallet found. Install MetaMask and try again.', 'red');
  };

  const handleSwitchArbitrumSepolia = async () => {
    if (walletMode !== 'injected' || !window.ethereum) {
      setWalletChainId(ARBITRUM_SEPOLIA_CHAIN_ID);
      notify('Demo wallet set to Arbitrum Sepolia (421614).', 'emerald');
      return;
    }
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: ARBITRUM_SEPOLIA_CHAIN_ID }]
      });
      setWalletChainId(ARBITRUM_SEPOLIA_CHAIN_ID);
      notify('Switched to Arbitrum Sepolia (421614).', 'emerald');
    } catch (err) {
      if (err?.code === 4902) {
        try {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: ARBITRUM_SEPOLIA_CHAIN_ID,
                chainName: 'Arbitrum Sepolia',
                nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
                rpcUrls: ['https://sepolia-rollup.arbitrum.io/rpc'],
                blockExplorerUrls: ['https://sepolia.arbiscan.io']
              }
            ]
          });
          setWalletChainId(ARBITRUM_SEPOLIA_CHAIN_ID);
          notify('Added & switched to Arbitrum Sepolia.', 'emerald');
        } catch {
          notify('Could not add Arbitrum Sepolia network.', 'red');
        }
      } else {
        notify('Network switch rejected.', 'red');
      }
    }
  };

  // --- Handlers: Stop-Loss Fixer, LLM Parser, Guardrails, Kill Switch & Execution ---
  const handleApplySuggestedSl = () => {
    if (!gmxPreview || !activeAgent) return;
    const cleanSl = formatCleanNumber(gmxPreview.suggestedSl);
    let next = activeAgent.prompt;
    if (/\b(?:no|without|ingen)\s+(?:stop[\s-]*loss|sl)\b/i.test(next)) {
      next = next.replace(
        /\b(?:no|without|ingen)\s+(?:stop[\s-]*loss|sl)\b/i,
        `stop loss $${cleanSl}`
      );
    } else if (/(?:stop[\s-]*loss|sl)\s*(?:at|:)?\s*\$?[\d,]+(?:\.\d+)?/i.test(next)) {
      next = next.replace(
        /(?:stop[\s-]*loss|sl)\s*(?:at|:)?\s*\$?[\d,]+(?:\.\d+)?/i,
        `stop loss $${cleanSl}`
      );
    } else if (/\bon\s+gmx/i.test(next)) {
      next = next.replace(/\bon\s+gmx/i, `, stop loss $${cleanSl} on GMX`);
    } else {
      next = `${next.trim()}, stop loss $${cleanSl}`;
    }
    setSavedAgents((prev) =>
      prev.map((a) => (a.id === activeAgent.id ? { ...a, prompt: next } : a))
    );
    setLlmIntentOverride(null);
    setLlmError(null);
    notify(`Updated "${activeAgent.name}" stop-loss to $${cleanSl}.`, 'emerald');
  };

  const handleProviderChange = (provider) => {
    setLlmProvider(provider);
    setLlmIntentOverride(null);
    setLlmError(null);
    if (provider === 'gemini') setLlmModel('gemini-3.5-flash-lite');
    if (provider === 'openai') setLlmModel('gpt-4o-mini');
  };

  const handleParseWithLLM = async () => {
    if (llmProvider === 'local') return;
    if (!llmApiKey.trim()) {
      setLlmError('Paste a test API key first (RAM only, never saved).');
      return;
    }
    setLlmLoading(true);
    setLlmError(null);
    const schema =
      commandMode === 'perp'
        ? '{"action":"OPEN_PERP","pair":"ETH-USD","side":"LONG"|"SHORT","collateral_usdc":number,"leverage":number,"stop_loss":number|null,"margin_mode":"ISOLATED","route":"GMX_V2"}'
        : '{"action":"SWAP"|"REBALANCE","params":{"input_token":"USDC","output_token":"ETH","pair":"ETH/USDC","amount_usd":number,"target_price":string,"max_slippage_pct":number,"route":"UNISWAP V3"|"COWSWAP"|"1INCH"|"CURVE"}}';

    try {
      let rawText = '';
      if (llmProvider === 'gemini') {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(llmModel)}:generateContent?key=${encodeURIComponent(llmApiKey.trim())}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: `Return ONLY valid JSON matching: ${schema}` }]
              },
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0, responseMimeType: 'application/json' }
            })
          }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
        rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      } else {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${llmApiKey.trim()}`
          },
          body: JSON.stringify({
            model: llmModel,
            temperature: 0,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: `Return ONLY valid JSON matching: ${schema}` },
              { role: 'user', content: prompt }
            ]
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || `OpenAI HTTP ${res.status}`);
        rawText = data?.choices?.[0]?.message?.content || '';
      }

      const parsedJson = JSON.parse(rawText);
      const normalized = normalizeIntent(parsedJson, commandMode);
      setLlmIntentOverride(normalized);
      notify(`Parsed "${activeAgent.name}" via ${llmModel} (guardrails active).`, 'emerald');
    } catch (err) {
      setLlmError(err?.message || 'Could not parse AI response as JSON.');
    } finally {
      setLlmLoading(false);
    }
  };

  const toggleDex = (dex) => {
    setEnabledDexs((prev) =>
      prev.includes(dex) ? prev.filter((item) => item !== dex) : [...prev, dex]
    );
  };

  const togglePair = (pair) => {
    setAllowedPairs((prev) =>
      prev.includes(pair) ? prev.filter((item) => item !== pair) : [...prev, pair]
    );
  };

  const handleAdoptTemplate = (tpl) => {
    const existing = savedAgents.find(
      (a) => a.name.toLowerCase() === tpl.name.toLowerCase() && a.prompt === tpl.prompt
    );
    if (existing) {
      setSelectedAgentId(existing.id);
    } else {
      const parsed = parsePrompt(tpl.prompt, tpl.mode || 'spot', gmxPrices);
      const adopted = {
        id: `agent-tpl-${Date.now()}`,
        name: tpl.name,
        category: tpl.category,
        mode: tpl.mode || 'spot',
        prompt: tpl.prompt,
        bullets: buildAutoBullets(tpl.mode || 'spot', parsed)
      };
      setSavedAgents((prev) => [adopted, ...prev]);
      setSelectedAgentId(adopted.id);
    }
    setLlmIntentOverride(null);
    setLlmError(null);
    setHubAgentFilter('all');
    setView('terminal');
    setActiveTab('hub');
    notify(`Adopted "${tpl.name}" into Saved Agents (${tpl.price} · 0% perf fee)`, 'emerald');
  };

  const handleDeleteCustomTemplate = (id) => {
    setCustomTemplates((prev) => prev.filter((tpl) => tpl.id !== id));
    notify('Removed custom template.');
  };

  const handleKillSwitch = (mode = 'soft') => {
    setChainPending(true);
    setChainKill(true)
      .then(async () => {
        await refreshChain();
        notify('Stop confirmed on-chain.', 'red');
        if (mode === 'hard' && walletAddress) {
          const r = await closeAll(walletAddress);
          notify(r.failed ? `${r.failed} of ${r.total} GMX position(s) did NOT close.` : `Closed ${r.total} GMX position(s).`, r.failed ? 'red' : 'emerald');
        }
      })
      .catch(() => notify('WARNING: stop NOT saved on-chain.', 'red'))
      .finally(() => setChainPending(false));
    setKillSwitchRevoked(true);
    setConfirmModalOpen(false);
    const closedCount = openPositions.length;
    if (mode === 'hard') {
      setOpenPositions([]);
      notify(
        `HARD KILL: Simulated closing ${closedCount} GMX perp(s) & revoked all session keys.`,
        'red'
      );
      setAuditLogs((prev) => [
        {
          id: `log-${Date.now()}`,
          timestamp: nowTime(),
          promptHash: '0xHARD...KILL',
          modelId: 'policy-contract',
          intent: `HARD_KILL // Closed ${closedCount} GMX v2 perp(s) to USDC + removeSubaccount()`,
          status: 'REVOKED [HARD KILL]',
          txHash: mockHash(`hard-${Date.now()}`)
        },
        ...prev
      ]);
      return;
    }

    notify('SOFT KILL: Session keys revoked. Open GMX positions left untouched.', 'red');
    setAuditLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: nowTime(),
        promptHash: '0xSOFT...KILL',
        modelId: 'policy-contract',
        intent: 'SOFT_KILL // Revoked ERC-4337 session keys (perps remain open)',
        status: 'REVOKED [SOFT KILL]',
        txHash: mockHash(`soft-${Date.now()}`)
      },
      ...prev
    ]);
  };

  const handleReauthorizeKeys = async () => {
    setChainPending(true);
    try {
      await setChainKill(false);
      await refreshChain();
    } catch {
      notify('Still stopped: not confirmed on-chain.', 'red');
      return;
    } finally {
      setChainPending(false);
    }
    setKillSwitchRevoked(false);
    notify('Re-authorized ERC-4337 session keys with active guardrails.', 'emerald');
    setAuditLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: nowTime(),
        promptHash: '0xAUTH...KEYS',
        modelId: 'erc4337-kernel',
        intent: `REAUTH_KEYS // Max $${maxTradeCap} · ${maxLeverageCap}x max · SL:${mandatoryStopLoss ? 'ON' : 'OFF'}`,
        status: 'PASSED',
        txHash: mockHash(`reauth-${Date.now()}`)
      },
      ...prev
    ]);
  };

  const handleClosePosition = (posId) => {
    const pos = positionsWithPnl.find((p) => p.id === posId);
    if (!pos) return;
    setOpenPositions((prev) => prev.filter((p) => p.id !== posId));
    notify(
      `Closed ${pos.side} ${pos.pair} (${pos.pnlUsd >= 0 ? '+' : ''}${formatUsd(pos.pnlUsd)} uPnL).`,
      pos.pnlUsd >= 0 ? 'emerald' : 'neutral'
    );
    setAuditLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: nowTime(),
        promptHash: mockHash(`close-${pos.id}`),
        modelId: 'gmx-v2-router',
        intent: `CLOSE_PERP ${pos.side} ${pos.pair} ${pos.leverage}x (uPnL: ${pos.pnlUsd >= 0 ? '+' : ''}${formatUsd(pos.pnlUsd)})`,
        status: 'PASSED',
        txHash: mockHash(`close-tx-${Date.now()}`)
      },
      ...prev
    ]);
  };

  const performExecution = () => {
    setConfirmModalOpen(false);
    const status = policyEvaluation.passed ? 'PASSED' : policyEvaluation.label;
    const txHash = policyEvaluation.passed ? mockHash(`tx-${Date.now()}`) : '—';

    if (commandMode === 'perp') {
      const baseSymbol = (effectiveIntent.pair || 'ETH-USD').split('-')[0] || 'ETH';
      const entryPrice = gmxPrices[baseSymbol] ?? GMX_FALLBACK_PRICES[baseSymbol] ?? 2800;

      if (policyEvaluation.passed) {
        setDailySpent((prev) => prev + (effectiveIntent.collateral_usdc || 0));
        setOpenPositions((prev) => [
          {
            id: `pos-${Date.now()}`,
            pair: effectiveIntent.pair || 'ETH-USD',
            baseSymbol,
            side: effectiveIntent.side === 'SHORT' ? 'SHORT' : 'LONG',
            collateralUsd: effectiveIntent.collateral_usdc || 250,
            leverage: Math.max(1, effectiveIntent.leverage || 1),
            entryPrice,
            stopLoss: effectiveIntent.stop_loss ?? null,
            openedAt: nowTime(),
            agentName: activeAgent.name
          },
          ...prev
        ]);
        notify(
          `Executed [${activeAgent.name}] ${effectiveIntent.side} ${effectiveIntent.pair} ${effectiveIntent.leverage}x on GMX v2`,
          'emerald'
        );
      } else {
        notify(`Execution blocked: ${policyEvaluation.label}`, 'red');
      }

      setAuditLogs((prev) => [
        {
          id: `log-${Date.now()}`,
          timestamp: nowTime(),
          promptHash: mockHash(prompt + Date.now()),
          modelId: activeModelId,
          intent: `[${activeAgent.name}] OPEN_PERP ${effectiveIntent.side} ${effectiveIntent.pair} ${effectiveIntent.leverage}x ($${effectiveIntent.collateral_usdc}, SL:${effectiveIntent.stop_loss ?? 'NONE'}) [GMX_V2]`,
          status,
          txHash
        },
        ...prev
      ]);
      return;
    }

    const sp = effectiveIntent.params || {
      amount_usd: 0,
      input_token: 'USDC',
      output_token: 'ETH',
      route: 'UNISWAP V3'
    };

    if (policyEvaluation.passed) {
      setDailySpent((prev) => prev + (sp.amount_usd || 0));
      notify(
        `Executed [${activeAgent.name}] ${effectiveIntent.action} $${sp.amount_usd} ${sp.input_token} → ${sp.output_token}`,
        'emerald'
      );
    } else {
      notify(`Execution blocked: ${policyEvaluation.label}`, 'red');
    }

    setAuditLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: nowTime(),
        promptHash: mockHash(prompt + Date.now()),
        modelId: activeModelId,
        intent: `[${activeAgent.name}] ${effectiveIntent.action} $${sp.amount_usd} ${sp.input_token} → ${sp.output_token} (${sp.route})`,
        status,
        txHash
      },
      ...prev
    ]);
  };

  const contractSaysYes = async () => {
    if (!walletConnected) {
      notify('Connect your wallet first.', 'red');
      return false;
    }
    const perp = commandMode === 'perp';
    const usd = perp ? effectiveIntent.collateral_usdc : effectiveIntent.params?.amount_usd;
    try {
      const ok = await chainAllows(walletAddress, usd || 0, perp ? effectiveIntent.leverage || 1 : 1);
      if (!ok) notify('Your contract says NO. Check saved limits and kill switch.', 'red');
      return ok;
    } catch {
      notify('Could not check the contract. Nothing was executed.', 'red');
      return false;
    }
  };

  const handleSignAndExecute = async () => {
    if (!walletConnected || !window.ethereum) {
      setConfirmModalOpen(false);
      notify('Connect your wallet first.', 'red');
      return;
    }
    const message = `InfoChain test order (no funds move)\n${JSON.stringify(effectiveIntent)}\n${new Date().toISOString()}`;
    const hex = '0x' + Array.from(new TextEncoder().encode(message), (b) => b.toString(16).padStart(2, '0')).join('');
    if (!(await contractSaysYes())) {
      setConfirmModalOpen(false);
      return;
    }
    try {
      await window.ethereum.request({ method: 'personal_sign', params: [hex, walletAddress] });
      performExecution();
    } catch {
      setConfirmModalOpen(false);
      notify('Not signed. Nothing was executed.', 'red');
    }
  };

  const handleExecuteClick = () => {
    if (!policyEvaluation.passed) {
      // Log blocked attempt for tamper-evident EU AI Act trail
      performExecution();
      return;
    }
    if (executionMode === 'ask') {
      setConfirmModalOpen(true);
    } else {
      contractSaysYes().then((ok) => ok && performExecution());
    }
  };

  const handleCopy = async (id, text) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(id);
      notify('Copied to clipboard.', 'emerald');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } else {
      notify('Clipboard unavailable — select and copy manually.', 'red');
    }
  };

  const handleExportAuditJson = () => {
    try {
      const payload = {
        exportedAt: new Date().toISOString(),
        app: 'INFOCHAIN AI Agent Hub v2.5',
        guardrails: {
          maxTradeCap,
          dailyCap,
          maxLeverageCap,
          maxSlippageCap,
          mandatoryStopLoss,
          enabledDexs,
          allowedPairs
        },
        auditLogs
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `infochain-audit-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('Downloaded audit log JSON.', 'emerald');
    } catch {
      notify('Could not export JSON in this sandbox.', 'red');
    }
  };

  const handleResetDemoData = () => {
    setSavedAgents(INITIAL_SAVED_AGENTS);
    setSelectedAgentId(INITIAL_SAVED_AGENTS[0].id);
    setEditingAgentId(null);
    setHubAgentFilter('all');
    setMaxTradeCap(500);
    setDailyCap(2000);
    setDailySpent(350);
    setMaxLeverageCap(5);
    setMaxSlippageCap(1.0);
    setMandatoryStopLoss(true);
    setEnabledDexs(['UNISWAP V3', 'COWSWAP', '1INCH', 'GMX V2']);
    setAllowedPairs(['ETH/USDC', 'WBTC/USDC', 'LINK/USDC']);
    setAuditLogs(INITIAL_LOGS);
    setCustomTemplates([]);
    setLlmIntentOverride(null);
    setKillSwitchRevoked(false);
    refreshChain(true);
    setOpenPositions(INITIAL_POSITIONS);
    setConfirmModalOpen(false);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // Ignore sandbox storage restrictions
    }
    notify('Reset saved agents, guardrails, positions & audit logs to defaults.');
  };

  const activeChainLabel =
    walletChainId.toLowerCase() === ARBITRUM_SEPOLIA_CHAIN_ID
      ? 'ARB SEPOLIA'
      : walletChainId.toLowerCase() === ARBITRUM_ONE_CHAIN_ID
      ? 'ARBITRUM ONE'
      : walletChainId
      ? `CHAIN ${walletChainId}`
      : 'NO CHAIN';

  const isWrongNetwork =
    walletConnected &&
    walletMode === 'injected' &&
    walletChainId.toLowerCase() !== ARBITRUM_SEPOLIA_CHAIN_ID &&
    walletChainId.toLowerCase() !== ARBITRUM_ONE_CHAIN_ID;

  // Reusable modal overlays (FAQ + Human-in-the-Loop Execution Sheet) + Toast
  const renderModals = () => (
    <>
      {confirmModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 font-mono">
          <div className="w-full max-w-md border border-zinc-700 bg-[#0d1015] text-zinc-100">
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
              <span className="text-xs font-bold tracking-[0.14em] text-white">
                HUMAN-IN-THE-LOOP // REVIEW &amp; SIGN
              </span>
              <span className="px-1.5 py-0.5 border border-emerald-700 bg-emerald-950/40 text-emerald-300 text-[9px]">
                GUARDRAILS PASS
              </span>
            </div>
            <div className="p-4 space-y-2.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-zinc-500">ACTIVE AGENT</span>
                <span className="font-bold text-white">{activeAgent.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">ACTION</span>
                <span className="text-zinc-100">{effectiveIntent.action}</span>
              </div>
              {commandMode === 'perp' && gmxPreview ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">MARKET &amp; SIDE</span>
                    <span className={gmxPreview.isLong ? 'text-emerald-300' : 'text-red-300'}>
                      {gmxPreview.isLong ? 'LONG' : 'SHORT'} {gmxPreview.pair} ({gmxPreview.leverage}x)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">COLLATERAL / SIZE</span>
                    <span className="text-white">
                      {formatUsd(gmxPreview.collateralUsd)} / {formatUsd(gmxPreview.sizeDeltaUsd, 0)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">EST. LIQ PRICE</span>
                    <span className="text-amber-300">
                      {gmxPreview.estLiqPrice === 0
                        ? 'NONE (1x)'
                        : `$${formatCleanNumber(gmxPreview.estLiqPrice)}`}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">STOP-LOSS</span>
                    <span className="text-zinc-200">
                      {gmxPreview.hasSl ? `$${formatCleanNumber(Number(gmxPreview.sl))}` : 'NONE'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">ROUTE / MODE</span>
                    <span className="text-cyan-200">GMX v2 ({gmxOrderMode.toUpperCase()})</span>
                  </div>
                </>
              ) : spotQuote ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">SPEND</span>
                    <span className="text-white">{formatUsd(spotQuote.amountUsd)} USDC</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">EST. OUTPUT</span>
                    <span className="text-emerald-300">
                      ~{spotQuote.estOut.toFixed(4)} {spotQuote.outRaw}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">MAX SLIPPAGE</span>
                    <span className="text-zinc-200">{spotQuote.slippagePct.toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">ROUTE</span>
                    <span className="text-cyan-200">
                      {effectiveIntent.params?.route || 'UNISWAP V3'}
                    </span>
                  </div>
                </>
              ) : null}
              <div className="border border-zinc-800 bg-[#07090c] p-2.5 text-[10px] text-zinc-400">
                Simulated execution inside your browser. Your wallet signs a message. No funds move and the trade is simulated.
              </div>
            </div>
            <div className="px-4 py-3 border-t border-zinc-800 flex justify-end gap-2">
              <button
                onClick={() => setConfirmModalOpen(false)}
                className="px-3 py-1.5 border border-zinc-700 hover:border-zinc-500 text-[10px] text-zinc-300"
              >
                CANCEL
              </button>
              <button
                onClick={handleSignAndExecute}
                className="px-4 py-1.5 border border-emerald-600 bg-emerald-950/50 hover:bg-emerald-900/60 text-[10px] font-bold text-emerald-200 tracking-wider"
              >
                SIGN &amp; EXECUTE (SIM) →
              </button>
            </div>
          </div>
        </div>
      )}

      {faqOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 font-mono">
          <div className="w-full max-w-xl max-h-[85vh] overflow-y-auto border border-zinc-700 bg-[#0d1015] text-zinc-100">
            <div className="sticky top-0 px-4 py-3 border-b border-zinc-800 bg-[#0d1015] flex items-center justify-between">
              <span className="text-xs font-bold tracking-[0.14em] text-white">
                INFOCHAIN // FAQ &amp; TIER 1.5 ARCHITECTURE
              </span>
              <button
                onClick={() => setFaqOpen(false)}
                className="px-2 py-0.5 border border-zinc-700 hover:border-zinc-400 text-[10px] text-zinc-300"
              >
                CLOSE ×
              </button>
            </div>
            <div className="p-4 space-y-3">
              {t.faq.map((item, idx) => (
                <div key={idx} className="border border-zinc-800 bg-[#07090c] p-3 space-y-1">
                  <div className="text-[11px] font-bold text-white">{item.q}</div>
                  <div className="text-[11px] text-zinc-400 leading-relaxed">{item.a}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-[60] max-w-sm border px-3.5 py-2.5 font-mono text-[11px] shadow-none ${
            toast.tone === 'red'
              ? 'border-red-700 bg-[#1a0d0f] text-red-200'
              : toast.tone === 'emerald'
              ? 'border-emerald-700 bg-[#0b1712] text-emerald-200'
              : 'border-zinc-700 bg-[#11151c] text-zinc-100'
          }`}
        >
          {toast.message}
        </div>
      )}
    </>
  );

  // ============================================================================
  // SCREEN 1: MONOCHROME SKYLINE LANDING PAGE
  // ============================================================================
  if (view === 'landing') {
    const previewTradeValue =
      commandMode === 'perp'
        ? effectiveIntent.collateral_usdc ?? 0
        : effectiveIntent.params?.amount_usd ?? 0;

    return (
      <div className="relative min-h-screen w-full overflow-x-hidden bg-[#090b0f] text-zinc-100 flex flex-col">
        <MonochromeSkylineBackdrop />

        {/* Header */}
        <header className="relative z-10 w-full border-b border-white/10 px-5 md:px-10 py-4 flex flex-wrap items-center justify-between gap-4">
          <button
            onClick={() => setView('landing')}
            className="font-mono text-sm md:text-base font-bold tracking-[0.22em] text-white border border-white/30 px-3 py-1.5 bg-black/30 hover:bg-white/10 transition-colors"
          >
            [ INFOCHAIN ]
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-[11px] font-mono tracking-[0.16em] text-zinc-300">
            <button
              onClick={() => {
                setView('terminal');
                setActiveTab('hub');
              }}
              className="hover:text-white transition-colors"
            >
              {t.nav.hub}
            </button>
            <span className="text-white/20">|</span>
            <button
              onClick={() => handleOpenCreatePage('spot')}
              className="hover:text-white transition-colors"
            >
              {t.nav.create}
            </button>
            <span className="text-white/20">|</span>
            <button
              onClick={() => {
                setView('terminal');
                setActiveTab('agents');
              }}
              className="hover:text-white transition-colors"
            >
              {t.nav.agents}
            </button>
            <span className="text-white/20">|</span>
            <button
              onClick={() => {
                setView('terminal');
                setActiveTab('guardrails');
              }}
              className="hover:text-white transition-colors"
            >
              {t.nav.guardrails}
            </button>
            <span className="text-white/20">|</span>
            <button
              onClick={() => {
                setView('terminal');
                setActiveTab('audit');
              }}
              className="hover:text-white transition-colors"
            >
              {t.nav.audit}
            </button>
            <span className="text-white/20">|</span>
            <button
              onClick={() => setFaqOpen(true)}
              className="hover:text-white transition-colors"
            >
              {t.nav.faq}
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              onClick={handleConnectWallet}
              className="flex items-center gap-2 border border-white/35 bg-white/[0.06] hover:bg-white/[0.12] px-3 py-1.5 font-mono text-[10px] md:text-[11px] tracking-[0.12em] text-white transition-colors"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  walletConnected ? 'bg-emerald-400' : 'bg-zinc-400'
                }`}
              />
              {walletConnected ? formatAddress(walletAddress) : t.nav.connect}
            </button>

            <button
              onClick={() => setLang((prev) => (prev === 'en' ? 'da' : 'en'))}
              className="flex items-center gap-2 border border-white/25 bg-black/40 hover:bg-white/10 px-3 py-1.5 font-mono text-[10px] md:text-[11px] tracking-[0.12em] text-zinc-200 transition-colors"
            >
              {lang === 'en' ? <DanishFlag /> : <EnglishFlag />}
              {t.nav.langToggle}
            </button>
          </div>
        </header>

        {/* Hero Split Layout */}
        <main className="relative z-10 flex-1 w-full max-w-[1360px] mx-auto px-5 md:px-10 py-10 md:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Hero Copy */}
          <div className="lg:col-span-7 space-y-6">
            <div className="font-mono text-[11px] tracking-[0.2em] text-zinc-300">
              {t.hero.eyebrow}
            </div>

            <h1 className="font-mono text-4xl sm:text-5xl xl:text-6xl font-bold tracking-[0.06em] leading-[1.06] text-white">
              <span className="block">{t.hero.titleLine1}</span>
              <span className="block">{t.hero.titleLine2}</span>
              <span className="block">{t.hero.titleLine3}</span>
            </h1>

            <p className="font-mono text-xs sm:text-sm text-zinc-300 max-w-xl leading-relaxed">
              {t.hero.desc}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={() => {
                  setView('terminal');
                  setActiveTab('hub');
                }}
                className="border border-white/60 bg-white/10 hover:bg-white hover:text-black px-5 py-3 font-mono text-xs tracking-[0.14em] text-white transition-colors"
              >
                {t.hero.ctaPrimary}
              </button>
              <button
                onClick={() => {
                  setView('terminal');
                  setActiveTab('agents');
                }}
                className="border border-white/30 bg-black/40 hover:border-white/70 px-5 py-3 font-mono text-xs tracking-[0.14em] text-zinc-200 transition-colors"
              >
                {t.hero.ctaSecondary}
              </button>
            </div>

            <div className="pt-4 flex items-center gap-3 font-mono text-[10px] tracking-[0.14em] text-zinc-400">
              <div className="flex -space-x-1.5">
                {['NQ', 'DF', 'OC'].map((initials) => (
                  <span
                    key={initials}
                    className="w-6 h-6 rounded-full border border-white/25 bg-zinc-900 flex items-center justify-center text-[8px] text-zinc-200"
                  >
                    {initials}
                  </span>
                ))}
              </div>
              <span className="text-emerald-400">●</span>
              <span>{t.hero.trust}</span>
            </div>
          </div>

          {/* Right Translucent Glass Active Agent Preview Panel */}
          <div className="lg:col-span-5">
            <div className="border border-white/20 bg-black/55 backdrop-blur-md p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-xs font-bold tracking-[0.14em] text-white">
                    {t.preview.deckTitle}
                  </div>
                  <div className="font-mono text-[10px] text-zinc-400">{t.preview.deckSub}</div>
                </div>
                <span
                  className={`px-2 py-0.5 border font-mono text-[9px] uppercase ${
                    commandMode === 'perp'
                      ? 'border-cyan-800 bg-cyan-950/40 text-cyan-200'
                      : 'border-emerald-800 bg-emerald-950/40 text-emerald-200'
                  }`}
                >
                  {commandMode === 'perp' ? 'GMX PERP' : 'SPOT'}
                </span>
              </div>

              <div className="border border-white/15 bg-white/[0.04] p-3 font-mono text-[11px] text-zinc-200 space-y-1.5">
                <div className="font-bold text-white">{activeAgent.name}</div>
                <ul className="space-y-1 text-[10px] text-zinc-300">
                  {(activeAgent.bullets || []).slice(0, 3).map((b, i) => (
                    <li key={i} className="flex gap-1.5 leading-snug">
                      <span className="text-zinc-500">•</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border border-white/15 bg-white/[0.03] p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] tracking-[0.14em] text-zinc-400">
                    {t.preview.intentTitle}
                  </span>
                  <span
                    className={`w-2 h-2 rounded-full ${
                      policyEvaluation.passed ? 'bg-emerald-400' : 'bg-red-400'
                    }`}
                  />
                </div>
                <div className="font-mono text-[11px] text-zinc-200 flex flex-wrap gap-x-3 gap-y-1">
                  <span>Action: {effectiveIntent.action}</span>
                  <span className="text-zinc-600">|</span>
                  <span>
                    {commandMode === 'perp'
                      ? `Pair: ${effectiveIntent.pair}`
                      : `Token: ${effectiveIntent.params?.output_token || 'ETH'}`}
                  </span>
                  <span className="text-zinc-600">|</span>
                  <span>
                    Route:{' '}
                    {commandMode === 'perp'
                      ? effectiveIntent.route
                      : effectiveIntent.params?.route || 'UNISWAP V3'}
                  </span>
                  <span className="text-zinc-600">|</span>
                  <span>Max: ${previewTradeValue}</span>
                </div>
              </div>

              <div className="border border-white/15 bg-white/[0.03] p-3 space-y-1.5 font-mono text-[11px]">
                <div className="text-[10px] tracking-[0.14em] text-zinc-400 mb-1">
                  {t.preview.guardTitle}
                </div>
                <div className="flex items-center justify-between text-zinc-300">
                  <span>{t.preview.maxTrade}</span>
                  <span className="flex items-center gap-1.5 text-white">
                    ${maxTradeCap}
                    <span className="text-emerald-400">✓</span>
                  </span>
                </div>
                <div className="flex items-center justify-between text-zinc-300">
                  <span>{t.preview.dailyCap}</span>
                  <span className="flex items-center gap-1.5 text-white">
                    ${dailyCap.toLocaleString('en-US')}
                    <span className="text-emerald-400">✓</span>
                  </span>
                </div>
                <div className="flex items-center justify-between text-zinc-300">
                  <span>{t.preview.maxLev}</span>
                  <span className="flex items-center gap-1.5 text-white">
                    {maxLeverageCap}x isolated
                    <span className="text-emerald-400">✓</span>
                  </span>
                </div>
              </div>

              <button
                onClick={() => handleKillSwitch('soft')}
                className="w-full border border-red-800/80 bg-red-950/45 hover:bg-red-900/55 px-3 py-2.5 font-mono text-[10px] font-bold tracking-[0.14em] text-red-200 transition-colors"
              >
                {killSwitchRevoked ? t.preview.killActive : t.preview.killSwitch}
              </button>

              <div className="space-y-2 pt-1">
                <div className="font-mono text-[10px] tracking-[0.14em] text-zinc-400">
                  {t.preview.creatorsTitle}
                </div>
                {CREATOR_TEMPLATES.slice(0, 2).map((tpl) => (
                  <div
                    key={tpl.id}
                    className="border border-white/15 bg-white/[0.03] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 font-mono">
                      <div className="text-[11px] font-bold text-white truncate">{tpl.name}</div>
                      <div className="text-[9px] text-zinc-400 truncate">
                        SaaS: {tpl.price} · 0% Perf Fee · {tpl.category}
                      </div>
                    </div>
                    <button
                      onClick={() => handleAdoptTemplate(tpl)}
                      className="font-mono text-[10px] text-zinc-200 hover:text-white whitespace-nowrap border border-white/20 px-2 py-1 hover:border-white/60 transition-colors"
                    >
                      {t.preview.adoptAction}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>

        {/* Footer EU AI Act disclosure */}
        <footer className="relative z-10 border-t border-white/10 px-5 md:px-10 py-3 font-mono text-[10px] text-zinc-500 flex flex-wrap items-center justify-between gap-2">
          <span>{t.terminal.aiNotice}</span>
          <span>INFOCHAIN // {t.terminal.versionTag}</span>
        </footer>

        {renderModals()}
      </div>
    );
  }

  // ============================================================================
  // SCREEN 2: SWISS-TERMINAL DARK CONFIGURATION WORKSPACE (#0A0C10)
  // ============================================================================
  const activeSnippet =
    REPO_STARTER_FILES.find((f) => f.id === activeSnippetId) || REPO_STARTER_FILES[0];

  return (
    <div className="min-h-screen w-full bg-[#0A0C10] text-zinc-100 font-mono flex flex-col overflow-x-hidden">
      {/* Top Terminal Bar */}
      <header className="w-full border-b border-zinc-800 bg-[#0d1015] px-4 md:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => setView('landing')}
            className="text-sm font-bold tracking-[0.2em] text-white hover:text-cyan-200 transition-colors whitespace-nowrap"
            title="Back to landing page"
          >
            INFOCHAIN
          </button>
          <span className="hidden md:inline text-[10px] text-zinc-500 tracking-wider whitespace-nowrap">
            {t.terminal.versionTag}
          </span>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 overflow-x-auto max-w-full">
          {[
            { id: 'hub', label: t.nav.hub },
            { id: 'create', label: t.nav.create },
            { id: 'agents', label: t.nav.agents },
            { id: 'guardrails', label: t.nav.guardrails },
            { id: 'audit', label: t.nav.audit },
            { id: 'ship', label: t.nav.ship }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-[11px] tracking-[0.14em] border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-white text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Right Utilities */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFaqOpen(true)}
            className="px-2.5 py-1.5 border border-zinc-800 hover:border-zinc-600 text-[10px] text-zinc-400 hover:text-white"
          >
            {t.nav.faq}
          </button>
          <button
            onClick={handleConnectWallet}
            className="flex items-center gap-1.5 border border-zinc-700 bg-zinc-950 hover:border-zinc-500 px-2.5 py-1.5 text-[10px] text-zinc-200 whitespace-nowrap"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                walletConnected ? 'bg-emerald-400' : 'bg-zinc-500'
              }`}
            />
            {walletConnected
              ? `${formatAddress(walletAddress)}${walletMode === 'demo' ? ' (DEMO)' : ''}`
              : t.nav.connect}
          </button>
          <button
            onClick={() => setLang((prev) => (prev === 'en' ? 'da' : 'en'))}
            className="flex items-center gap-1.5 border border-zinc-800 bg-zinc-950 hover:border-zinc-600 px-2.5 py-1.5 text-[10px] text-zinc-300"
          >
            {lang === 'en' ? <DanishFlag /> : <EnglishFlag />}
            <span className="hidden sm:inline">{lang === 'en' ? 'DA' : 'EN'}</span>
          </button>
        </div>
      </header>

      {/* Contextual Status Banners */}
      {isWrongNetwork && (
        <div className="w-full border-b border-amber-800/80 bg-amber-950/35 px-4 md:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200">
          <span>
            Connected network ({activeChainLabel}) is not Arbitrum Sepolia (421614) or Arbitrum One
            (42161).
          </span>
          <button
            onClick={handleSwitchArbitrumSepolia}
            className="px-2.5 py-1 border border-amber-600 hover:bg-amber-900/50 text-[10px] font-bold"
          >
            SWITCH TO ARBITRUM SEPOLIA
          </button>
        </div>
      )}

      {killSwitchRevoked && (
        <div className="w-full border-b border-red-800/80 bg-red-950/40 px-4 md:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-red-200">
          <span>
            {chainState?.killed
              ? 'KILL SWITCH ENGAGED (confirmed on-chain).'
              : 'SITE STOPPED. Not confirmed on-chain yet.'}
          </span>
          <button
            onClick={handleReauthorizeKeys}
            className="px-2.5 py-1 border border-emerald-700 bg-emerald-950/50 hover:bg-emerald-900/60 text-[10px] font-bold text-emerald-200"
          >
            {t.terminal.reauthBtn}
          </button>
        </div>
      )}

      {/* Workspace Container */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-6 py-5 space-y-5">
        {/* ---------------- TAB: HUB (COMMAND DECK) ---------------- */}
        {activeTab === 'hub' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <section className="lg:col-span-8 space-y-3 min-w-0">
              <div className="border border-zinc-800 bg-[#0d1015]">
                <div className="px-4 py-3 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-[0.14em] text-white">
                  {t.terminal.commandTitle}
                </span>
                <div className="flex items-center gap-2 text-[10px]">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      oracleStatus === 'live'
                        ? 'bg-emerald-400'
                        : oracleStatus === 'loading'
                        ? 'bg-cyan-400'
                        : 'bg-zinc-500'
                    }`}
                  />
                  <span className="text-zinc-400">
                    GMX ORACLE: {oracleStatus.toUpperCase()}
                    {oracleUpdatedAt ? ` · ${oracleUpdatedAt}` : ''}
                  </span>
                  <button
                    onClick={refreshOraclePrices}
                    className="px-1.5 py-0.5 border border-zinc-800 hover:border-zinc-500 text-zinc-300"
                    title="Refresh oracle prices"
                  >
                    ↻
                  </button>
                </div>
              </div>
                <TradingViewChart
                  symbol={`BINANCE:${(commandMode === 'perp'
                    ? (effectiveIntent.pair || 'ETH-USD').split('-')[0]
                    : effectiveIntent.params?.output_token || 'ETH'
                  ).replace('WBTC', 'BTC')}USDT`}
                />
              </div>
              <div className="border border-zinc-800 bg-[#0d1015]">
                <div className="flex border-b border-zinc-800 text-[10px] tracking-[0.14em]">
                  {['agents', 'positions'].map((id) => (
                    <button key={id} onClick={() => setDockTab(id)}
                      className={`px-4 py-2 uppercase border-b-2 ${dockTab === id ? 'border-white text-white' : 'border-transparent text-zinc-500'}`}>
                      {id}{id === 'positions' ? ` (${positionsWithPnl.length})` : ''}
                    </button>
                  ))}
                </div>
                <div className="p-3 max-h-[360px] overflow-y-auto">
                  {dockTab === 'agents' ? (
                    <div>
                      {/* Saved Agents Mini-Dashboard (replaces raw Hub text input) */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold tracking-[0.14em] text-zinc-300">
                        SAVED AGENTS ({savedAgents.length})
                      </span>
                      <div className="flex border border-zinc-800 text-[9px]">
                        {['all', 'spot', 'perp'].map((f) => (
                          <button
                            key={f}
                            onClick={() => setHubAgentFilter(f)}
                            className={`px-2 py-0.5 uppercase transition-colors ${
                              hubAgentFilter === f
                                ? 'bg-zinc-200 text-black font-bold'
                                : 'bg-zinc-950 text-zinc-500 hover:text-zinc-200'
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <div className="flex border border-zinc-800 text-[9px]">
                        <button
                          onClick={() => setExecutionMode('ask')}
                          className={`px-2 py-1 ${
                            executionMode === 'ask'
                              ? 'bg-zinc-800 text-white'
                              : 'bg-zinc-950 text-zinc-500 hover:text-zinc-300'
                          }`}
                        >
                          {t.terminal.askFirst}
                        </button>
                        <button
                          onClick={() => setExecutionMode('auto')}
                          className={`px-2 py-1 border-l border-zinc-800 ${
                            executionMode === 'auto'
                              ? 'bg-zinc-800 text-white'
                              : 'bg-zinc-950 text-zinc-500 hover:text-zinc-300'
                          }`}
                        >
                          {t.terminal.autoExec}
                        </button>
                      </div>
                      <button
                        onClick={() => handleOpenCreatePage(commandMode)}
                        className="px-2.5 py-1 border border-cyan-700 bg-cyan-950/40 hover:bg-cyan-900/50 text-[10px] font-bold text-cyan-200 tracking-wider whitespace-nowrap"
                      >
                        {t.terminal.newAgentBtn}
                      </button>
                    </div>
                  </div>

                  {visibleHubAgents.length === 0 ? (
                    <div className="border border-zinc-800 bg-[#07090c] p-4 text-center text-[11px] text-zinc-500 space-y-2">
                      <div>No saved {hubAgentFilter.toUpperCase()} agents yet.</div>
                      <button
                        onClick={() =>
                          handleOpenCreatePage(hubAgentFilter === 'perp' ? 'perp' : 'spot')
                        }
                        className="px-3 py-1 border border-cyan-700 text-cyan-200 text-[10px]"
                      >
                        {t.terminal.newAgentBtn}
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {visibleHubAgents.map((agent) => {
                        const isSelected = agent.id === activeAgent.id;
                        const cardIntent = parsePrompt(agent.prompt, agent.mode, gmxPrices);
                        const cardPolicy = evaluateIntentPolicy(cardIntent, agent.mode);
                        return (
                          <div
                            key={agent.id}
                            onClick={() => handleSelectAgent(agent)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleSelectAgent(agent);
                              }
                            }}
                            className={`border p-2 flex flex-col justify-between gap-1.5 text-left cursor-pointer transition-colors ${
                              isSelected
                                ? 'border-cyan-500 bg-cyan-950/20'
                                : 'border-zinc-800 bg-[#07090c] hover:border-zinc-600'
                            }`}
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                        killSwitchRevoked
                                          ? 'bg-red-500'
                                          : cardPolicy.passed
                                          ? 'bg-emerald-400'
                                          : 'bg-amber-400'
                                      }`}
                                    />
                                    <span className="text-xs font-bold text-white truncate">
                                      {agent.name}
                                    </span>
                                  </div>
                                  <div className="text-[9px] text-zinc-500 mt-0.5 truncate">
                                    {agent.category}
                                  </div>
                                </div>
                                <span
                                  className={`px-1.5 py-0.5 border text-[8px] uppercase shrink-0 ${
                                    agent.mode === 'perp'
                                      ? 'border-cyan-800 bg-cyan-950/40 text-cyan-300'
                                      : 'border-emerald-800 bg-emerald-950/30 text-emerald-300'
                                  }`}
                                >
                                  {agent.mode === 'perp' ? 'PERP' : 'SPOT'}
                                </span>
                              </div>

                              <ul className="space-y-1 text-[10px] text-zinc-300 pt-0.5">
                                {(agent.bullets || []).slice(0, 1).map((b, i) => (
                                  <li key={i} className="flex gap-1.5 leading-snug">
                                    <span className="text-zinc-600 shrink-0">•</span>
                                    <span>{b}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/80 text-[9px]">
                              <span
                                className={
                                  isSelected
                                    ? 'text-cyan-300 font-bold'
                                    : cardPolicy.passed
                                    ? 'text-emerald-400/90'
                                    : 'text-amber-400/90'
                                }
                              >
                                {isSelected
                                  ? '● ACTIVE'
                                  : cardPolicy.passed
                                  ? 'READY'
                                  : 'LIMIT BLOCK'}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleEditAgent(agent);
                                  }}
                                  className="px-1.5 py-0.5 border border-zinc-700 hover:border-cyan-500 text-zinc-300 hover:text-cyan-200"
                                >
                                  EDIT
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteSavedAgent(agent.id);
                                  }}
                                  className="px-1.5 py-0.5 border border-zinc-800 hover:border-red-600 text-zinc-500 hover:text-red-300"
                                  title="Delete agent"
                                >
                                  ×
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
</div>
                    </div>
                  ) : (
                    <div>
                      {/* Open GMX v2 Positions Tracker */}
              <div className="border border-zinc-800 bg-[#0d1015] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold tracking-[0.14em] text-white">
                    OPEN GMX v2 POSITIONS ({positionsWithPnl.length})
                  </span>
                  <span
                    className={`text-[10px] font-bold ${
                      totalUnrealizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    uPnL: {totalUnrealizedPnl >= 0 ? '+' : ''}
                    {formatUsd(totalUnrealizedPnl)}
                  </span>
                </div>

                {positionsWithPnl.length === 0 ? (
                  <div className="border border-zinc-800 bg-[#07090c] p-3 text-[10px] text-zinc-500 text-center">
                    No open perpetual positions. Select a PERP agent and execute to simulate one.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {positionsWithPnl.map((pos) => (
                      <div
                        key={pos.id}
                        className="border border-zinc-800 bg-[#07090c] p-2.5 space-y-1.5 text-[10px]"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-bold ${
                                pos.side === 'LONG' ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {pos.side}
                            </span>
                            <span className="font-bold text-white">{pos.pair}</span>
                            <span className="text-zinc-500">{pos.leverage}x</span>
                            {pos.isLiq && <span className="text-red-400 font-bold">LIQUIDATED</span>}
                          </div>
                          <button
                            onClick={() => handleClosePosition(pos.id)}
                            className="px-2 py-0.5 border border-zinc-700 hover:border-red-600 text-[9px] text-zinc-300 hover:text-red-200"
                          >
                            CLOSE
                          </button>
                        </div>
                        <div className="flex flex-wrap justify-between gap-2 text-[9px] text-zinc-400">
                          <span>Entry ${formatCleanNumber(pos.entryPrice)}</span>
                          <span>Mark ${formatCleanNumber(pos.markPrice)}</span>
                          <span>
                            Liq{' '}
                            {pos.liqPrice === 0
                              ? 'NONE'
                              : `$${formatCleanNumber(pos.liqPrice)}`}
                          </span>
                          <span
                            className={`font-bold ${
                              pos.pnlUsd >= 0 ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {pos.pnlUsd >= 0 ? '+' : ''}
                            {formatUsd(pos.pnlUsd)} ({pos.roePct.toFixed(1)}%)
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
                    </div>
                  )}
                </div>
              </div>
            </section>
            <aside className="lg:col-span-4 space-y-3 min-w-0">
              <div className="flex border border-zinc-800 text-[10px] tracking-[0.14em]">
                {['trade', 'limits'].map((id) => (
                  <button key={id} onClick={() => setSideTab(id)}
                    className={`flex-1 py-2 uppercase ${sideTab === id ? 'bg-zinc-800 text-white' : 'text-zinc-500'}`}>
                    {id}
                  </button>
                ))}
              </div>
              {sideTab === 'trade' ? (
                <div className="border border-zinc-800 bg-[#0d1015] p-3 space-y-3">
                  {/* Active Agent Intent Engine Bar */}
                  <div className="border border-zinc-800 bg-[#07090c] p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="text-zinc-500 tracking-wider">INTENT ENGINE:</span>
                        <select
                          value={llmProvider}
                          onChange={(e) => handleProviderChange(e.target.value)}
                          className="bg-zinc-950 border border-zinc-700 text-zinc-200 px-2 py-1 text-[10px] outline-none"
                        >
                          <option value="local">LOCAL SIMULATOR ($0)</option>
                          <option value="gemini">GEMINI API (LIVE)</option>
                          <option value="openai">OPENAI API (LIVE)</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[9px] text-zinc-500 hidden sm:inline">
                          TARGET: <span className="text-zinc-200">{activeAgent.name}</span>
                        </span>
                        {llmProvider !== 'local' && (
                          <button
                            onClick={handleParseWithLLM}
                            disabled={llmLoading}
                            className="px-3 py-1 border border-cyan-700 bg-cyan-950/40 hover:bg-cyan-900/50 text-cyan-200 text-[10px] tracking-wider disabled:opacity-50"
                          >
                            {llmLoading ? t.terminal.parsingAiBtn : t.terminal.parseAiBtn}
                          </button>
                        )}
                      </div>
                    </div>

                    {llmProvider !== 'local' && (
                      <div className="space-y-1.5 pt-1 border-t border-zinc-800/80">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={llmModel}
                            onChange={(e) => setLlmModel(e.target.value)}
                            placeholder="Model code"
                            className="bg-zinc-950 border border-zinc-800 px-2 py-1 text-[10px] text-zinc-200 outline-none focus:border-cyan-700"
                          />
                          <input
                            type="password"
                            value={llmApiKey}
                            onChange={(e) => setLlmApiKey(e.target.value)}
                            placeholder={
                              llmProvider === 'gemini'
                                ? 'AIza... (memory-only test key)'
                                : 'sk-... (memory-only test key)'
                            }
                            className="bg-zinc-950 border border-zinc-800 px-2 py-1 text-[10px] text-zinc-200 outline-none focus:border-cyan-700"
                          />
                        </div>
                        <div className="text-[9px] text-zinc-500">
                          Key stays in RAM only (never saved). Move to Vercel{' '}
                          <span className="text-zinc-300">/api/parse-intent</span> before public
                          launch.
                        </div>
                        {llmError && (
                          <div className="text-[10px] text-red-400 border border-red-900/60 bg-red-950/30 px-2 py-1">
                            {llmError}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                
                  {/* Live Spot Quote OR GMX v2 Perpetual Order Ticket */}
                {commandMode === 'spot' && spotQuote ? (
                  <div className="grid grid-cols-2  gap-2 text-[10px]">
                    <div className="border border-zinc-800/80 bg-zinc-950/70 p-2">
                      <div className="text-[9px] text-zinc-500">EST. OUTPUT</div>
                      <div className="font-bold text-emerald-300 mt-0.5">
                        {spotQuote.estOut.toFixed(4)} {spotQuote.outRaw}
                      </div>
                    </div>
                    <div className="border border-zinc-800/80 bg-zinc-950/70 p-2">
                      <div className="text-[9px] text-zinc-500">MIN RECEIVED</div>
                      <div className="font-bold text-zinc-200 mt-0.5">
                        {spotQuote.minOut.toFixed(4)} {spotQuote.outRaw}
                      </div>
                    </div>
                    <div className="border border-zinc-800/80 bg-zinc-950/70 p-2">
                      <div className="text-[9px] text-zinc-500">ORACLE SPOT</div>
                      <div className="font-bold text-zinc-200 mt-0.5">
                        ${formatCleanNumber(spotQuote.unitPrice)}
                      </div>
                    </div>
                    <div className="border border-zinc-800/80 bg-zinc-950/70 p-2">
                      <div className="text-[9px] text-zinc-500">ROUTE</div>
                      <div className="font-bold text-zinc-200 mt-0.5">
                        {effectiveIntent.params?.route || 'UNISWAP V3'}
                      </div>
                    </div>
                  </div>
                ) : gmxPreview ? (
                  <div className="border border-cyan-900/60 bg-cyan-950/15 p-3 space-y-2.5 text-[10px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold tracking-wider text-cyan-200">
                        GMX v2 ISOLATED PERP TICKET // {gmxPreview.pair}
                      </span>
                      <div className="flex border border-zinc-800 text-[9px]">
                        <button
                          onClick={() => setGmxOrderMode('express')}
                          className={`px-2 py-0.5 ${
                            gmxOrderMode === 'express'
                              ? 'bg-cyan-300 text-black font-bold'
                              : 'bg-zinc-950 text-zinc-400'
                          }`}
                        >
                          EXPRESS
                        </button>
                        <button
                          onClick={() => setGmxOrderMode('classic')}
                          className={`px-2 py-0.5 border-l border-zinc-800 ${
                            gmxOrderMode === 'classic'
                              ? 'bg-cyan-300 text-black font-bold'
                              : 'bg-zinc-950 text-zinc-400'
                          }`}
                        >
                          CLASSIC
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2  gap-2">
                      <div className="border border-zinc-800 bg-zinc-950/70 p-2">
                        <div className="text-[9px] text-zinc-500">MARK PRICE</div>
                        <div className="font-bold text-white mt-0.5">
                          ${formatCleanNumber(gmxPreview.markPrice)}
                        </div>
                      </div>
                      <div className="border border-zinc-800 bg-zinc-950/70 p-2">
                        <div className="text-[9px] text-zinc-500">NOTIONAL SIZE</div>
                        <div className="font-bold text-cyan-200 mt-0.5">
                          {formatUsd(gmxPreview.sizeDeltaUsd, 0)} ({gmxPreview.leverage}x)
                        </div>
                      </div>
                      <div className="border border-zinc-800 bg-zinc-950/70 p-2">
                        <div className="text-[9px] text-zinc-500">EST. LIQ PRICE</div>
                        <div className="font-bold text-amber-300 mt-0.5">
                          {gmxPreview.estLiqPrice === 0
                            ? 'NONE (1x)'
                            : `$${formatCleanNumber(gmxPreview.estLiqPrice)}`}
                        </div>
                      </div>
                      <div className="border border-zinc-800 bg-zinc-950/70 p-2">
                        <div className="text-[9px] text-zinc-500">STOP-LOSS</div>
                        <div
                          className={`font-bold mt-0.5 ${
                            !gmxPreview.hasSl
                              ? 'text-amber-400'
                              : gmxPreview.slSideValid
                              ? 'text-emerald-300'
                              : 'text-red-400'
                          }`}
                        >
                          {gmxPreview.hasSl
                            ? `$${formatCleanNumber(Number(gmxPreview.sl))} (${gmxPreview.slDistancePct?.toFixed(1)}%)`
                            : 'MISSING'}
                        </div>
                      </div>
                    </div>

                    {(!gmxPreview.hasSl || !gmxPreview.slSideValid) && (
                      <div className="border border-amber-800/70 bg-amber-950/30 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-amber-200">
                        <span>
                          {!gmxPreview.hasSl
                            ? 'Missing stop-loss for this leveraged intent.'
                            : `Stop-loss ($${formatCleanNumber(Number(gmxPreview.sl))}) is on the wrong side of ${gmxPreview.isLong ? 'LONG' : 'SHORT'} mark price ($${formatCleanNumber(gmxPreview.markPrice)}).`}
                        </span>
                        <button
                          onClick={handleApplySuggestedSl}
                          className="px-2 py-0.5 border border-amber-500 bg-amber-950 hover:bg-amber-900 text-[9px] font-bold"
                        >
                          FIX SL ({gmxPreview.isLong ? '-5%' : '+5%'} → $
                          {formatCleanNumber(gmxPreview.suggestedSl)})
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <button
                        onClick={() => setShowSdkPayload((prev) => !prev)}
                        className="text-[9px] text-cyan-300 hover:underline"
                      >
                        {showSdkPayload ? 'HIDE' : 'SHOW'} @gmx-io/sdk/v2 PAYLOAD
                      </button>
                      <span className="text-[9px] text-zinc-500">
                        Est. keeper fee: ~0.00025 ETH
                      </span>
                    </div>

                    {showSdkPayload && (
                      <pre className="border border-zinc-800 bg-[#07090c] p-2.5 text-[10px] text-zinc-300 overflow-x-auto">
                        {JSON.stringify(gmxPreview.sdkPayload, null, 2)}
                      </pre>
                    )}
                  </div>
                ) : null}
                  {!policyEvaluation.passed && (
                    <div className="border border-amber-800 bg-amber-950/30 px-2 py-1.5 text-[10px] text-amber-300">
                      BLOCKED BY: {policyEvaluation.reasons.join(', ').replaceAll('_', ' ')}
                    </div>
                  )}
                  {/* Execute Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-zinc-800">
                  <div className="text-[10px] text-zinc-500">
                    SESSION KEY:{' '}
                    <span className={killSwitchRevoked ? 'text-red-400' : 'text-emerald-400'}>
                      {killSwitchRevoked ? 'REVOKED' : 'ACTIVE'}
                    </span>{' '}
                    // MODE:{' '}
                    <span className="text-zinc-300">
                      {executionMode === 'ask' ? 'ASK BEFORE EXEC' : 'AUTO-EXECUTE'}
                    </span>
                  </div>
                  <button
                    onClick={handleExecuteClick}
                    className={`px-4 py-2 border text-[11px] font-bold tracking-[0.12em] transition-colors ${
                      policyEvaluation.passed
                        ? 'border-cyan-600 bg-cyan-950/40 hover:bg-cyan-900/60 text-cyan-100'
                        : 'border-amber-800 bg-amber-950/30 hover:bg-amber-950/50 text-amber-300'
                    }`}
                  >
                    {!policyEvaluation.passed
                      ? 'LOG BLOCKED ATTEMPT →'
                      : executionMode === 'ask'
                      ? t.terminal.executeReviewBtn
                      : t.terminal.executeBtn}
                  </button>
                </div>
                </div>
              ) : (
                <div>
                  {/* Guardrails Control Card */}
              <div className="border border-zinc-800 bg-[#0d1015] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold tracking-[0.14em] text-white">
                    {t.terminal.guardTitle}
                  </span>
                  <button
                    onClick={() => setActiveTab('guardrails')}
                    className="text-[9px] text-cyan-300 hover:underline"
                  >
                    FULL CONFIG →
                  </button>
                </div>

                {/* Max Trade Cap */}
                <div className="space-y-0">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-zinc-400">{t.terminal.maxTradeLabel}</span>
                    <span className="font-bold text-white">${maxTradeCap}</span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={2000}
                    step={50}
                    value={maxTradeCap}
                    onChange={(e) => setMaxTradeCap(Number(e.target.value))}
                    className="w-full h-3 accent-zinc-200"
                  />
                </div>

                {/* Daily Limit */}
                <div className="space-y-0">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-zinc-400">{t.terminal.dailyCapLabel}</span>
                    <span className="font-bold text-white">
                      ${dailySpent} / ${dailyCap}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={500}
                    max={5000}
                    step={100}
                    value={dailyCap}
                    onChange={(e) => setDailyCap(Number(e.target.value))}
                    className="w-full h-3 accent-zinc-200"
                  />
                  <div className="h-1.5 w-full bg-zinc-900 border border-zinc-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        dailySpent >= dailyCap ? 'bg-red-500' : 'bg-emerald-500'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round((dailySpent / Math.max(1, dailyCap)) * 100))}%`
                      }}
                    />
                  </div>
                </div>

                {/* Max Leverage Cap */}
                <div className="space-y-0">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-zinc-400">{t.terminal.maxLevLabel}</span>
                    <span className="font-bold text-cyan-200">{maxLeverageCap}x</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={maxLeverageCap}
                    onChange={(e) => setMaxLeverageCap(Number(e.target.value))}
                    className="w-full h-3 accent-cyan-300"
                  />
                </div>

                <button
                  onClick={async () => {
                    try {
                      notify('Confirm in MetaMask...', 'emerald');
                      setChainPending(true);
                      await saveChainLimits(maxTradeCap, maxLeverageCap);
                      await refreshChain(true);
                      notify('Limits saved on-chain.', 'emerald');
                    } catch {
                      notify('Limits were not saved.', 'red');
                    } finally {
                      setChainPending(false);
                    }
                  }}
                  className="w-full py-2 border border-cyan-700 bg-cyan-950/40 text-[10px] font-bold text-cyan-200"
                >
                  SAVE LIMITS ON-CHAIN
                </button>
                <div className="text-[10px] text-zinc-400">{chainLabel}</div>

                {/* Max Slippage Cap */}
                <div className="space-y-0">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-zinc-400">{t.terminal.maxSlippageLabel}</span>
                    <span className="font-bold text-white">{maxSlippageCap.toFixed(1)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={3.0}
                    step={0.1}
                    value={maxSlippageCap}
                    onChange={(e) => setMaxSlippageCap(Number(e.target.value))}
                    className="w-full h-3 accent-zinc-200"
                  />
                </div>

                {/* Mandatory Stop-Loss */}
                <div className="flex items-center justify-between pt-1 text-[10px]">
                  <span className="text-zinc-400">{t.terminal.mandatorySlLabel}</span>
                  <button
                    onClick={() => setMandatoryStopLoss((prev) => !prev)}
                    className={`px-2 py-0.5 border text-[10px] font-bold ${
                      mandatoryStopLoss
                        ? 'border-emerald-700 bg-emerald-950/40 text-emerald-300'
                        : 'border-amber-700 bg-amber-950/40 text-amber-300'
                    }`}
                  >
                    {mandatoryStopLoss ? 'ENFORCED' : 'OPTIONAL'}
                  </button>
                </div>

                {/* Whitelisted DEX Routers */}
                <div className="space-y-1">
                  <div className="text-[10px] text-zinc-500 tracking-wider">
                    {t.terminal.dexLabel}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_DEXS.map((dex) => {
                      const on = enabledDexs.includes(dex);
                      return (
                        <button
                          key={dex}
                          onClick={() => toggleDex(dex)}
                          className={`px-1.5 py-0.5 border text-[9px] transition-colors ${
                            on
                              ? 'border-emerald-700/70 bg-emerald-950/30 text-emerald-300'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                          }`}
                        >
                          {dex} · {on ? 'ON' : 'OFF'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
                </div>
              )}
              <GmxPanel address={walletConnected ? walletAddress : ""} />
              {/* Dual-Mode Kill Switch */}
              <div className="border border-red-900/70 bg-[#120b0d] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold tracking-[0.14em] text-red-300">
                    ON-CHAIN KILL SWITCH // {killSwitchRevoked ? 'ENGAGED' : 'ARMED'}
                  </span>
                  <span className="text-[9px] text-zinc-400">
                    {openPositions.length} open perp(s)
                  </span>
                </div>
                {killSwitchRevoked ? (
                  <button
                    onClick={handleReauthorizeKeys}
                    className="w-full py-2.5 border border-emerald-700 bg-emerald-950/40 hover:bg-emerald-900/50 text-[10px] font-bold tracking-[0.14em] text-emerald-200"
                  >
                    {t.terminal.reauthBtn}
                  </button>
                ) : (
                  <div className="grid grid-cols-1  gap-2">
                    <button
                      onClick={() => handleKillSwitch('soft')}
                      className="py-2.5 px-2 border border-red-800 bg-red-950/50 hover:bg-red-900/60 text-[9px] font-bold tracking-wider text-red-200"
                    >
                      {t.terminal.softKill}
                    </button>
                    <button
                      onClick={() => handleKillSwitch('hard')}
                      className="py-2.5 px-2 border border-red-600 bg-red-900/50 hover:bg-red-800/70 text-[9px] font-bold tracking-wider text-white"
                    >
                      {t.terminal.hardKill}
                    </button>
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}

        {/* ---------------- TAB: CREATE & EDIT AGENTS PAGE ---------------- */}
        {activeTab === 'create' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT: Agent Builder Form */}
            <form
              onSubmit={handleSaveAgent}
              className="xl:col-span-7 border border-zinc-800 bg-[#0d1015] flex flex-col"
            >
              <div className="px-4 py-3 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-[0.14em] text-white">
                  {editingAgentId
                    ? `EDIT AGENT // ${draftName || 'UNTITLED'}`
                    : t.terminal.createTitle}
                </span>
                {editingAgentId && (
                  <button
                    type="button"
                    onClick={() => handleOpenCreatePage(draftMode)}
                    className="px-2.5 py-1 border border-zinc-700 hover:border-zinc-500 text-[10px] text-zinc-300"
                  >
                    + SWITCH TO NEW
                  </button>
                )}
              </div>

              <div className="p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] text-zinc-400 tracking-wider">
                      AGENT NAME *
                    </label>
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="e.g. Copenhagen ETH Sniper"
                      className="w-full bg-[#07090c] border border-zinc-800 focus:border-cyan-600 px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-zinc-400 tracking-wider">
                      CATEGORY / TAG
                    </label>
                    <input
                      type="text"
                      value={draftCategory}
                      onChange={(e) => setDraftCategory(e.target.value)}
                      placeholder="e.g. Dip Buyer, Momentum Perp"
                      className="w-full bg-[#07090c] border border-zinc-800 focus:border-cyan-600 px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] text-zinc-400 tracking-wider mr-1">MODE:</span>
                  <div className="flex border border-zinc-800">
                    <button
                      type="button"
                      onClick={() => handleDraftModeToggle('spot')}
                      className={`px-3 py-1.5 text-[10px] tracking-wider ${
                        draftMode === 'spot'
                          ? 'bg-zinc-200 text-black font-bold'
                          : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {t.terminal.spotMode}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDraftModeToggle('perp')}
                      className={`px-3 py-1.5 text-[10px] tracking-wider border-l border-zinc-800 ${
                        draftMode === 'perp'
                          ? 'bg-cyan-300 text-black font-bold'
                          : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {t.terminal.perpMode}
                    </button>
                  </div>
                </div>

                {/* Quick Structured Parameter Builder */}
                <div className="border border-zinc-800 bg-[#07090c] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-bold tracking-wider text-cyan-200">
                      QUICK PARAMETER BUILDER (AUTO-WRITES RULE &amp; BULLETS)
                    </span>
                    <button
                      type="button"
                      onClick={handleApplyQuickParams}
                      className="px-2.5 py-1 border border-cyan-700 bg-cyan-950/40 hover:bg-cyan-900/50 text-[10px] font-bold text-cyan-200"
                    >
                      APPLY PARAMETERS →
                    </button>
                  </div>

                  {draftMode === 'spot' ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[10px]">
                      <div className="space-y-1">
                        <label className="text-zinc-500">PAIR</label>
                        <select
                          value={qbPair}
                          onChange={(e) => setQbPair(e.target.value)}
                          className="w-full bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-zinc-200 outline-none"
                        >
                          {ALL_PAIRS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-zinc-500">SIZE (USD)</label>
                        <input
                          type="number"
                          min={10}
                          step={10}
                          value={qbAmount}
                          onChange={(e) => setQbAmount(Math.max(1, Number(e.target.value) || 0))}
                          className="w-full bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-zinc-200 outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-zinc-500">DEX ROUTER</label>
                        <select
                          value={qbDex}
                          onChange={(e) => setQbDex(e.target.value)}
                          className="w-full bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-zinc-200 outline-none"
                        >
                          {ALL_DEXS.filter((d) => d !== 'GMX V2').map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-zinc-500">TRIGGER</label>
                        <select
                          value={qbCondType}
                          onChange={(e) => setQbCondType(e.target.value)}
                          className="w-full bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-zinc-200 outline-none"
                        >
                          <option value="market">MARKET</option>
                          <option value="below">BELOW $</option>
                          <option value="above">ABOVE $</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-zinc-500">TARGET ($)</label>
                        <input
                          type="number"
                          disabled={qbCondType === 'market'}
                          value={qbCondPrice}
                          onChange={(e) =>
                            setQbCondPrice(Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-full bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-zinc-200 outline-none disabled:opacity-40"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-zinc-500">MAX SLIP (%)</label>
                        <input
                          type="number"
                          min={0.1}
                          max={5}
                          step={0.1}
                          value={qbSlippage}
                          onChange={(e) =>
                            setQbSlippage(Math.max(0.1, Number(e.target.value) || 0.5))
                          }
                          className="w-full bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-zinc-200 outline-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[10px]">
                      <div className="space-y-1">
                        <label className="text-zinc-500">GMX MARKET</label>
                        <select
                          value={qbPair.includes('-') ? qbPair : 'ETH-USD'}
                          onChange={(e) => setQbPair(e.target.value)}
                          className="w-full bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-zinc-200 outline-none"
                        >
                          {Object.keys(GMX_MARKET_LABELS).map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-zinc-500">DIRECTION</label>
                        <select
                          value={qbSide}
                          onChange={(e) => setQbSide(e.target.value)}
                          className="w-full bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-zinc-200 outline-none"
                        >
                          <option value="LONG">LONG</option>
                          <option value="SHORT">SHORT</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-zinc-500">COLLATERAL ($)</label>
                        <input
                          type="number"
                          min={10}
                          step={10}
                          value={qbAmount}
                          onChange={(e) => setQbAmount(Math.max(1, Number(e.target.value) || 0))}
                          className="w-full bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-zinc-200 outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-zinc-500">LEVERAGE ({qbLeverage}x)</label>
                        <input
                          type="range"
                          min={1}
                          max={10}
                          step={1}
                          value={qbLeverage}
                          onChange={(e) => setQbLeverage(Number(e.target.value))}
                          className="w-full accent-cyan-300 mt-2"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-zinc-500">STOP-LOSS</label>
                        <button
                          type="button"
                          onClick={() => setQbUseStopLoss((prev) => !prev)}
                          className={`w-full px-2 py-1.5 border text-left font-bold ${
                            qbUseStopLoss
                              ? 'border-emerald-700 bg-emerald-950/30 text-emerald-300'
                              : 'border-amber-800 bg-amber-950/30 text-amber-300'
                          }`}
                        >
                          {qbUseStopLoss ? '● ENABLED' : '○ NONE'}
                        </button>
                      </div>
                      <div className="space-y-1">
                        <label className="text-zinc-500">SL PRICE ($)</label>
                        <input
                          type="number"
                          disabled={!qbUseStopLoss}
                          value={qbStopLoss}
                          onChange={(e) =>
                            setQbStopLoss(Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-full bg-zinc-950 border border-zinc-800 px-2 py-1.5 text-zinc-200 outline-none disabled:opacity-40"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Dashboard Bullet Points Editor */}
                <div className="space-y-2">
                  <label className="text-[10px] text-zinc-400 tracking-wider">
                    DASHBOARD BULLET POINTS (SHOWN ON HUB CARD)
                  </label>
                  <div className="space-y-1.5">
                    {draftBullets.map((b, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="text-zinc-500 text-xs">•</span>
                        <input
                          type="text"
                          value={b}
                          onChange={(e) => handleUpdateDraftBullet(idx, e.target.value)}
                          className="flex-1 bg-[#07090c] border border-zinc-800 focus:border-cyan-600 px-2.5 py-1.5 text-[11px] text-zinc-200 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftBullet(idx)}
                          className="px-2 py-1.5 border border-zinc-800 hover:border-red-600 text-[10px] text-zinc-500 hover:text-red-300"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draftBulletInput}
                      onChange={(e) => setDraftBulletInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddDraftBullet();
                        }
                      }}
                      placeholder="Add a short bullet point about this agent..."
                      className="flex-1 bg-[#07090c] border border-zinc-800 focus:border-cyan-600 px-3 py-1.5 text-[11px] text-zinc-200 outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddDraftBullet}
                      className="px-3 py-1.5 border border-zinc-700 hover:border-cyan-500 text-[10px] text-zinc-200 whitespace-nowrap"
                    >
                      + ADD BULLET
                    </button>
                  </div>
                </div>

                {/* Rule Instructions (moved here from Hub) */}
                <div className="space-y-1.5">
                  <label className="text-[10px] text-zinc-400 tracking-wider">
                    AGENT EXECUTION INSTRUCTIONS (PARSED BY LLM / GUARDRAILS)
                  </label>
                  <textarea
                    rows={3}
                    value={draftPrompt}
                    onChange={(e) => setDraftPrompt(e.target.value)}
                    placeholder="Write exact trade instructions for this agent..."
                    className="w-full bg-[#07090c] border border-zinc-800 focus:border-cyan-600 p-3 text-xs text-zinc-100 outline-none resize-none"
                  />
                </div>

                {/* Optional Marketplace Publish */}
                <div className="border border-zinc-800 bg-[#07090c] p-3 flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftPublishTpl}
                      onChange={(e) => setDraftPublishTpl(e.target.checked)}
                      className="accent-cyan-400"
                    />
                    Also publish to Agents Marketplace (flat fee, 0% perf fee)
                  </label>
                  {draftPublishTpl && (
                    <input
                      type="text"
                      value={draftTplPrice}
                      onChange={(e) => setDraftTplPrice(e.target.value)}
                      placeholder="$15/mo"
                      className="w-28 bg-zinc-950 border border-zinc-700 px-2 py-1 text-[11px] text-white outline-none"
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('hub')}
                    className="px-4 py-2 border border-zinc-700 hover:border-zinc-500 text-[11px] text-zinc-300"
                  >
                    CANCEL
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 border border-emerald-600 bg-emerald-950/50 hover:bg-emerald-900/60 text-[11px] font-bold text-emerald-100 tracking-wider"
                  >
                    {editingAgentId ? 'UPDATE AGENT & OPEN HUB →' : 'SAVE AGENT TO HUB →'}
                  </button>
                </div>
              </div>
            </form>

            {/* RIGHT: Live Preview & Saved Roster Manager */}
            <section className="xl:col-span-5 space-y-5">
              <div className="border border-zinc-800 bg-[#0d1015] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold tracking-[0.14em] text-zinc-200">
                    LIVE HUB CARD PREVIEW
                  </span>
                  <span
                    className={`text-[10px] font-bold ${
                      draftPolicyEval.passed ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {draftPolicyEval.passed ? 'GUARDRAILS PASS' : 'BLOCKED BY LIMITS'}
                  </span>
                </div>

                <div className="border border-cyan-500/80 bg-cyan-950/15 p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            draftPolicyEval.passed ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        <span className="text-xs font-bold text-white">
                          {draftName.trim() || 'Untitled Agent'}
                        </span>
                      </div>
                      <div className="text-[9px] text-zinc-500 mt-0.5">
                        {draftCategory.trim() || 'Custom Strategy'}
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 border text-[8px] uppercase ${
                        draftMode === 'perp'
                          ? 'border-cyan-800 bg-cyan-950/40 text-cyan-300'
                          : 'border-emerald-800 bg-emerald-950/30 text-emerald-300'
                      }`}
                    >
                      {draftMode === 'perp' ? 'PERP' : 'SPOT'}
                    </span>
                  </div>
                  <ul className="space-y-1 text-[10px] text-zinc-300">
                    {(draftBullets.filter((b) => b.trim()).length > 0
                      ? draftBullets.filter((b) => b.trim())
                      : buildAutoBullets(draftMode, draftParsedIntent)
                    ).map((b, idx) => (
                      <li key={idx} className="flex gap-1.5 leading-snug">
                        <span className="text-zinc-600">•</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <pre className="border border-zinc-800 bg-[#07090c] p-3 text-[10px] text-cyan-200/90 overflow-x-auto leading-relaxed">
                  {JSON.stringify(
                    {
                      ...draftParsedIntent,
                      deterministic_check: draftPolicyEval.label
                    },
                    null,
                    2
                  )}
                </pre>
              </div>

              <div className="border border-zinc-800 bg-[#0d1015] p-4 space-y-2.5">
                <div className="text-[11px] font-bold tracking-[0.14em] text-zinc-200">
                  YOUR SAVED AGENTS ({savedAgents.length})
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {savedAgents.map((agent) => (
                    <div
                      key={agent.id}
                      className="border border-zinc-800 bg-[#07090c] px-3 py-2 flex items-center justify-between gap-2 text-[10px]"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{agent.name}</div>
                        <div className="text-[9px] text-zinc-500">
                          {agent.mode.toUpperCase()} · {agent.category}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditAgent(agent)}
                          className="px-2 py-0.5 border border-zinc-700 hover:border-cyan-500 text-zinc-300 hover:text-cyan-200"
                        >
                          EDIT
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateAgent(agent)}
                          className="px-2 py-0.5 border border-zinc-700 hover:border-zinc-500 text-zinc-400 hover:text-white"
                        >
                          DUP
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedAgent(agent.id)}
                          className="px-1.5 py-0.5 border border-zinc-800 hover:border-red-600 text-zinc-500 hover:text-red-300"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ---------------- TAB: AGENTS MARKETPLACE ---------------- */}
        {activeTab === 'agents' && (
          <div className="space-y-4">
            <div className="border border-zinc-800 bg-[#0d1015] p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xs font-bold tracking-[0.14em] text-white">
                  {t.terminal.creatorsTitle}
                </h2>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Prompt templates are licensed as software (like TradingView scripts or Notion
                  templates). 0% profit sharing, 0% custody.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handleOpenCreatePage(commandMode)}
                  className="px-3 py-1.5 border border-cyan-700 bg-cyan-950/40 hover:bg-cyan-900/50 text-[10px] font-bold text-cyan-200 tracking-wider"
                >
                  + BUILD NEW AGENT
                </button>
                <div className="flex border border-zinc-800 text-[10px]">
                  {['all', 'spot', 'perp'].map((f) => (
                    <button
                      key={f}
                      onClick={() => setAgentFilter(f)}
                      className={`px-3 py-1.5 uppercase ${
                        agentFilter === f
                          ? 'bg-zinc-200 text-black font-bold'
                          : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="border border-zinc-800 bg-[#0d1015] p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">{tpl.name}</span>
                          <span
                            className={`px-1.5 py-0.5 border text-[8px] uppercase ${
                              tpl.mode === 'perp'
                                ? 'border-cyan-800 bg-cyan-950/40 text-cyan-300'
                                : 'border-emerald-800 bg-emerald-950/30 text-emerald-300'
                            }`}
                          >
                            {tpl.mode}
                          </span>
                          {tpl.isCustom && (
                            <span className="px-1.5 py-0.5 border border-zinc-600 text-[8px] text-zinc-300">
                              CUSTOM
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-0.5">
                          {tpl.category} · by {tpl.creator}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-bold text-white">{tpl.price}</div>
                        <div className="text-[9px] text-emerald-400">0% perf fee</div>
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-300 leading-relaxed">{tpl.desc}</p>
                    <div className="border border-zinc-800 bg-[#07090c] px-2.5 py-2 text-[10px] text-zinc-400">
                      {tpl.prompt}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800">
                    <span className="text-[9px] text-zinc-500">{tpl.recommendedCap}</span>
                    <div className="flex items-center gap-2">
                      {tpl.isCustom && (
                        <button
                          onClick={() => handleDeleteCustomTemplate(tpl.id)}
                          className="px-2.5 py-1.5 border border-zinc-800 hover:border-red-600 text-[10px] text-zinc-500 hover:text-red-300"
                        >
                          DELETE
                        </button>
                      )}
                      <button
                        onClick={() => handleAdoptTemplate(tpl)}
                        className="px-3.5 py-1.5 border border-zinc-600 hover:border-white bg-zinc-950 hover:bg-zinc-900 text-[10px] font-bold text-white tracking-wider"
                      >
                        [ ADOPT TEMPLATE ]
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ---------------- TAB: GUARDRAILS & WALLET ---------------- */}
        {activeTab === 'guardrails' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 border border-zinc-800 bg-[#0d1015] p-5 space-y-5">
              <h2 className="text-xs font-bold tracking-[0.14em] text-white">
                {t.terminal.guardTitle}
              </h2>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-400">{t.terminal.maxTradeLabel}</span>
                    <span className="text-white font-bold">${maxTradeCap}</span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={2500}
                    step={50}
                    value={maxTradeCap}
                    onChange={(e) => setMaxTradeCap(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-400">{t.terminal.dailyCapLabel}</span>
                    <span className="text-white font-bold">
                      ${dailySpent} spent / ${dailyCap} limit
                    </span>
                  </div>
                  <input
                    type="range"
                    min={500}
                    max={10000}
                    step={100}
                    value={dailyCap}
                    onChange={(e) => setDailyCap(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                  <button
                    onClick={() => {
                      setDailySpent(0);
                      notify('Reset daily spent counter to $0.');
                    }}
                    className="text-[10px] text-cyan-300 hover:underline"
                  >
                    Reset simulated daily spent ($0)
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-400">{t.terminal.maxLevLabel}</span>
                    <span className="text-cyan-200 font-bold">{maxLeverageCap}x isolated</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={maxLeverageCap}
                    onChange={(e) => setMaxLeverageCap(Number(e.target.value))}
                    className="w-full accent-cyan-300"
                  />
                </div>

                <div className="flex items-center justify-between border border-zinc-800 bg-[#07090c] p-3">
                  <div>
                    <div className="text-xs text-white font-bold">
                      {t.terminal.mandatorySlLabel}
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      Rejects GMX v2 leveraged intents missing a valid stop-loss price.
                    </div>
                  </div>
                  <button
                    onClick={() => setMandatoryStopLoss((prev) => !prev)}
                    className={`px-3 py-1.5 border text-[10px] font-bold ${
                      mandatoryStopLoss
                        ? 'border-emerald-700 bg-emerald-950/40 text-emerald-300'
                        : 'border-amber-700 bg-amber-950/40 text-amber-300'
                    }`}
                  >
                    {mandatoryStopLoss ? 'ENFORCED' : 'OPTIONAL'}
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-400">{t.terminal.maxSlippageLabel}</span>
                    <span className="text-white font-bold">{maxSlippageCap.toFixed(1)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={3.0}
                    step={0.1}
                    value={maxSlippageCap}
                    onChange={(e) => setMaxSlippageCap(Number(e.target.value))}
                    className="w-full accent-zinc-200"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] text-zinc-400 tracking-wider">
                    {t.terminal.dexLabel}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_DEXS.map((dex) => {
                      const on = enabledDexs.includes(dex);
                      return (
                        <button
                          key={dex}
                          onClick={() => toggleDex(dex)}
                          className={`px-2.5 py-1 border text-[10px] transition-colors ${
                            on
                              ? 'border-emerald-700/70 bg-emerald-950/30 text-emerald-300'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                          }`}
                        >
                          {dex} · {on ? 'ON' : 'OFF'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] text-zinc-400 tracking-wider">
                    {t.terminal.pairsLabel}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_PAIRS.map((pair) => {
                      const on = allowedPairs.includes(pair);
                      return (
                        <button
                          key={pair}
                          onClick={() => togglePair(pair)}
                          className={`px-2.5 py-1 border text-[10px] transition-colors ${
                            on
                              ? 'border-zinc-500 bg-zinc-900 text-zinc-100'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-600'
                          }`}
                        >
                          {pair}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-5">
              {/* Wallet Status Card */}
              <div className="border border-zinc-800 bg-[#0d1015] p-5 space-y-3 text-xs">
                <div className="font-bold tracking-[0.14em] text-white">
                  WALLET &amp; NETWORK SESSION
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-zinc-500">PROVIDER</span>
                  <span className="text-zinc-200">
                    {hasInjectedWallet ? 'Detected (window.ethereum)' : 'Demo Fallback'}
                  </span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-zinc-500">ADDRESS</span>
                  <span className="text-white">
                    {walletConnected ? formatAddress(walletAddress) : 'Disconnected'}
                  </span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-zinc-500">NETWORK</span>
                  <span className="text-cyan-200">{activeChainLabel}</span>
                </div>
                <div className="text-[10px] text-zinc-400">
                  {walletBalanceEth !== null
                    ? `Balance: ${walletBalanceEth} ETH`
                    : 'Click Connect to test'}
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    onClick={handleConnectWallet}
                    className="px-3 py-1.5 border border-zinc-600 hover:border-white text-[10px] text-white"
                  >
                    {walletConnected ? 'DISCONNECT' : t.nav.connect}
                  </button>
                  <button
                    onClick={handleSwitchArbitrumSepolia}
                    className="px-3 py-1.5 border border-cyan-800 hover:border-cyan-500 text-[10px] text-cyan-200"
                  >
                    SWITCH ARB SEPOLIA
                  </button>
                </div>
              </div>

              {/* Reset Workspace */}
              <div className="border border-zinc-800 bg-[#0d1015] p-5 space-y-2.5">
                <div className="text-xs font-bold tracking-[0.14em] text-white">
                  LOCAL STORAGE &amp; DEMO RESET
                </div>
                <p className="text-[10px] text-zinc-400 leading-relaxed">
                  Your saved agents, guardrails, positions, and audit logs persist automatically in
                  browser localStorage (API keys never saved).
                </p>
                <button
                  onClick={handleResetDemoData}
                  className="px-3 py-1.5 border border-zinc-700 hover:border-red-600 text-[10px] text-zinc-300 hover:text-red-300"
                >
                  RESET ALL DEMO DATA
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ---------------- TAB: AUDIT LOG ---------------- */}
        {activeTab === 'audit' && (
          <div className="space-y-4">
            <div className="border border-zinc-800 bg-[#0d1015] p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xs font-bold tracking-[0.14em] text-white">
                  {t.terminal.auditTitle}
                </h2>
                <p className="text-[10px] text-zinc-400 mt-1">{t.terminal.aiNotice}</p>
              </div>
              <button
                onClick={handleExportAuditJson}
                className="px-3 py-1.5 border border-cyan-700 bg-cyan-950/40 hover:bg-cyan-900/50 text-[10px] font-bold text-cyan-200"
              >
                EXPORT JSON LOG ↓
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap border border-zinc-800 text-[10px]">
                {['ALL', 'PASSED', 'BLOCKED', 'KILLS'].map((f) => (
                  <button
                    key={f}
                    onClick={() => setAuditFilter(f)}
                    className={`px-3 py-1.5 ${
                      auditFilter === f
                        ? 'bg-zinc-200 text-black font-bold'
                        : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="Search agent, hash, model, status..."
                className="w-full sm:w-72 bg-[#07090c] border border-zinc-800 focus:border-cyan-600 px-3 py-1.5 text-[11px] text-zinc-200 outline-none"
              />
            </div>

            <div className="border border-zinc-800 bg-[#0d1015] overflow-x-auto">
              <table className="w-full text-left text-[10px] min-w-[720px]">
                <thead className="border-b border-zinc-800 bg-[#07090c] text-zinc-500">
                  <tr>
                    <th className="px-3 py-2.5">TIME</th>
                    <th className="px-3 py-2.5">PROMPT HASH</th>
                    <th className="px-3 py-2.5">MODEL</th>
                    <th className="px-3 py-2.5">STRUCTURED INTENT</th>
                    <th className="px-3 py-2.5">POLICY STATUS</th>
                    <th className="px-3 py-2.5">TX HASH</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {filteredAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-zinc-500">
                        No audit events match this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredAuditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-white/[0.02]">
                        <td className="px-3 py-2.5 text-zinc-400 whitespace-nowrap">
                          {log.timestamp}
                        </td>
                        <td className="px-3 py-2.5 text-zinc-300 whitespace-nowrap">
                          {log.promptHash}
                        </td>
                        <td className="px-3 py-2.5 text-zinc-400 whitespace-nowrap">
                          {log.modelId}
                        </td>
                        <td className="px-3 py-2.5 text-zinc-200">{log.intent}</td>
                        <td
                          className={`px-3 py-2.5 font-bold whitespace-nowrap ${
                            log.status === 'PASSED'
                              ? 'text-emerald-400'
                              : String(log.status).includes('REVOKED')
                              ? 'text-red-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {log.status}
                        </td>
                        <td className="px-3 py-2.5 text-cyan-300 whitespace-nowrap">
                          {log.txHash}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ---------------- TAB: SHIP & EXPORT ---------------- */}
        {activeTab === 'ship' && (
          <div className="space-y-5">
            <div className="border border-zinc-800 bg-[#0d1015] p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xs font-bold tracking-[0.14em] text-white">
                  {t.terminal.shipTitle}
                </h2>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Everything needed to move this prototype into a private GitHub repo, wire live
                  Arbitrum Sepolia + GMX v2 SDK execution, and deploy cleanly.
                </p>
              </div>
              <button
                onClick={handleExportAuditJson}
                className="px-3 py-1.5 border border-zinc-700 hover:border-cyan-500 text-[10px] text-zinc-200"
              >
                EXPORT JSON LOG
              </button>
            </div>

            {/* Deployment Commands */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SHIP_COMMANDS.map((item) => (
                <div
                  key={item.id}
                  className="border border-zinc-800 bg-[#0d1015] p-4 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold tracking-wider text-white">
                        {item.label}
                      </span>
                      <button
                        onClick={() => handleCopy(item.id, item.cmd)}
                        className="px-2 py-0.5 border border-zinc-700 hover:border-cyan-500 text-[9px] text-cyan-200 shrink-0"
                      >
                        {copiedId === item.id ? 'COPIED ✓' : 'COPY CMD'}
                      </button>
                    </div>
                    <p className="text-[10px] text-zinc-400">{item.note}</p>
                  </div>
                  <pre className="border border-zinc-800 bg-[#07090c] p-2.5 text-[10px] text-emerald-300 overflow-x-auto whitespace-pre-wrap break-all">
                    {item.cmd}
                  </pre>
                </div>
              ))}
            </div>

            {/* Recommended Hosting Matrix */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {HOSTING_OPTIONS.map((host) => (
                <div key={host.id} className="border border-zinc-800 bg-[#0d1015] p-4 space-y-2">
                  <div className="text-xs font-bold text-white">{host.name}</div>
                  <div className="text-[10px] text-cyan-300">{host.cost}</div>
                  <div className="text-[10px] text-zinc-300 leading-relaxed">{host.bestFor}</div>
                  <div className="text-[9px] text-zinc-500 pt-1 border-t border-zinc-800">
                    {host.note}
                  </div>
                </div>
              ))}
            </div>

            {/* Ready-to-Paste Starter Repo Files */}
            <div className="border border-zinc-800 bg-[#0d1015]">
              <div className="px-4 py-3 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {REPO_STARTER_FILES.map((file) => (
                    <button
                      key={file.id}
                      onClick={() => setActiveSnippetId(file.id)}
                      className={`px-2.5 py-1 border text-[10px] ${
                        activeSnippetId === file.id
                          ? 'border-cyan-500 bg-cyan-950/30 text-cyan-200'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {file.path}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => handleCopy(activeSnippet.id, activeSnippet.code)}
                  className="px-3 py-1 border border-zinc-700 hover:border-cyan-500 text-[10px] text-cyan-200"
                >
                  {copiedId === activeSnippet.id ? 'COPIED ✓' : 'COPY FILE'}
                </button>
              </div>
              <div className="p-4 space-y-2">
                <div className="text-[10px] text-zinc-400">{activeSnippet.note}</div>
                <pre className="border border-zinc-800 bg-[#07090c] p-3 text-[10px] text-zinc-200 overflow-x-auto leading-relaxed">
                  {activeSnippet.code}
                </pre>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer Transparency Strip */}
      <footer className="border-t border-zinc-800/80 bg-[#0d1015] px-4 md:px-6 py-2.5 text-[10px] text-zinc-500 flex flex-wrap items-center justify-between gap-2">
        <span>{t.terminal.aiNotice}</span>
        <span>
          ORACLE: {oracleStatus.toUpperCase()} · SAVED AGENTS: {savedAgents.length}
        </span>
      </footer>

      {renderModals()}
    </div>
  );
}
