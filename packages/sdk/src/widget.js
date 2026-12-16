// RUNE4663 market widget. Drop on any page:
//   <script type="module" src="https://rune4663.com/sdk/widget.js"></script>
//   <rune4663-market market="1"></rune4663-market>
// Reads the public API only. Optional attributes: theme="light", site="https://testnet.rune4663.com".
const ORIGIN = new URL(import.meta.url).origin;

const css = `
:host{display:block;max-width:360px;font:14px/1.4 ui-sans-serif,system-ui,sans-serif;--bg:#14131a;--fg:#f3ece4;--mute:#9a9188;--line:#2a2731;--acc:#ec6e15}
:host([theme=light]){--bg:#fbf6f0;--fg:#1d1a17;--mute:#6f665d;--line:#e6dcd0}
a{display:block;padding:16px;border:1px solid var(--line);border-radius:16px;background:var(--bg);color:var(--fg);text-decoration:none;transition:transform .15s,border-color .15s}
a:hover{transform:translateY(-1px);border-color:var(--acc)}
.top{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.name{font-weight:600;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sym{color:var(--acc);font-size:18px}
.px{font:600 22px/1.2 ui-monospace,monospace;margin-top:8px}
svg{display:block;width:100%;height:44px;margin-top:10px}
dl{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0 0;font:12px ui-monospace,monospace}
dt{color:var(--mute)}dd{margin:2px 0 0}
.foot{margin-top:12px;color:var(--mute);font:11px ui-monospace,monospace}
`;

const fmt = (n, d = 4) => n.toLocaleString("en-US", n >= 1 ? { maximumFractionDigits: d } : { maximumSignificantDigits: 3 });

export function spark(closes, w = 300, h = 44) {
  if (closes.length < 2) return "";
  const lo = Math.min(...closes), hi = Math.max(...closes), span = hi - lo || 1;
  const pts = closes.map((c, i) => `${((i / (closes.length - 1)) * w).toFixed(1)},${(h - 2 - ((c - lo) / span) * (h - 4)).toFixed(1)}`);
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="var(--acc)" stroke-width="2" points="${pts.join(" ")}"/></svg>`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

class RuneMarket extends HTMLElement {
  static observedAttributes = ["market", "site"];
  connectedCallback() { this.render(); }
  attributeChangedCallback() { if (this.isConnected) this.render(); }
  async render() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    const site = this.getAttribute("site") || ORIGIN;
    const id = Number(this.getAttribute("market"));
    if (!Number.isInteger(id) || id < 1) return;
    try {
      const [m, c] = await Promise.all([
        fetch(`${site}/api/v1/markets/${id}`).then((r) => r.json()),
        fetch(`${site}/api/v1/markets/${id}/candles?interval=1h`).then((r) => r.json()).catch(() => null),
      ]);
      const d = m.data;
      if (!d) return;
      const unit = 10 ** d.divisibility;
      const price = Number(d.ethReserve) / 1e18 / (Number(d.tokenReserve) / unit);
      const mcap = price * (Number(d.supply) / unit);
      const closes = (c?.data?.candles ?? []).map((k) => k.close);
      root.innerHTML = `<style>${css}</style><a href="${esc(site)}/runes/${id}" target="_blank" rel="noopener">
        <div class="top"><span class="name">${esc(d.runeName)}</span><span class="sym">${esc(d.symbol)}</span></div>
        <div class="px">${fmt(price, 8)} ETH</div>
        ${spark(closes)}
        <dl><div><dt>Mcap</dt><dd>${fmt(mcap)} ETH</dd></div>${d.holders ? `<div><dt>Holders</dt><dd>${d.holders}</dd></div>` : ""}${d.tradeCount ? `<div><dt>Trades</dt><dd>${d.tradeCount}</dd></div>` : ""}</dl>
        <div class="foot">${esc(d.runeId ?? d.state)} · RUNE4663 · 0% platform fee</div>
      </a>`;
    } catch {
      // Nothing renders on failure: a host page never shows a broken card.
    }
  }
}

if (typeof customElements !== "undefined" && !customElements.get("rune4663-market")) customElements.define("rune4663-market", RuneMarket);
