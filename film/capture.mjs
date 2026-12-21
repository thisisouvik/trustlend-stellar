// Run at the repo root after next build. Local fixtures only.
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { mkdirSync } from "node:fs";
import { SignJWT } from "jose";
import { chromium } from "playwright";
const require = createRequire(import.meta.url);
const port = 3498,
  origin = "http://127.0.0.1:" + port;
const id = "10000000-0000-4000-8000-000000000001",
  wallet = "G" + "A".repeat(52) + "WHF";
Object.assign(process.env, {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://localhost:1/fixture",
  DATABASE_DRIVER: "pg",
  READ_DATABASE_URL: "",
  SESSION_SECRET: randomBytes(48).toString("hex"),
  TRADE_VAULT_ADMIN_EMAILS: wallet,
  NEXT_PUBLIC_STELLAR_HORIZON_URL: "http://127.0.0.1:1",
  NEXT_PUBLIC_SOROBAN_RPC_URL: "http://127.0.0.1:1",
});
let role = "borrower";
const today = Date.now(),
  date = (d) => new Date(today + d * 864e5).toISOString(),
  names = { borrower: "Maya Chen", lender: "Alex Rivera", admin: "Sam Taylor" };
const base = {
  id,
  borrower_id: id,
  lender_id: id,
  pool_id: id,
  user_id: id,
  role: "admin",
  created_at: date(-60),
  updated_at: date(-1),
  opened_at: date(-20),
  requested_at: date(-12),
  funded_at: date(-10),
  due_at: date(50),
  status: "active",
  full_name: names.borrower,
  phone: "+12025550148",
  date_of_birth: "1998-06-04",
  country_code: "IN",
  kyc_status: "verified",
  kyc_verified_at: date(-40),
  kyc_submitted_at: date(-41),
  wallet_address: wallet,
  principal_amount: "500",
  apr_bps: 1200,
  duration_days: 60,
  funded_amount: "500",
  repaid_amount: "0",
  earned_interest: "4.50",
  metadata: {},
  currency: "XLM",
  name: "Community Pool",
  available_liquidity: "9400",
  total_liquidity: "12500",
  description: "Short-term working capital for verified borrowers.",
};
require("pg").Pool.prototype.query = async function (q) {
  const sql = q.text || q,
    from = sql.match(/from "([^"]+)"/)?.[1];
  const result = (rows) => ({ rows });
  if (from === "users") return result([[id, wallet, role, null, date(-90), null, names[role]]]);
  if (sql.includes('as "lender_count"') || sql.includes('from "loan_fundings" lf'))
    return result([
      [id, 500, 0, 1200, 60, id, names.borrower, wallet, 780, date(-1), 0, null],
      [id.slice(0, -1) + "2", 800, 200, 1000, 60, id, "Noah Lee", wallet, 695, date(-2), 1, null],
    ]);
  if (sql.includes("group by") && from === "profiles")
    return result([
      ["admin", 1],
      ["borrower", 2],
      ["lender", 1],
    ]);
  if (sql.includes("count(*)"))
    return result([[from === "profiles" ? (sql.includes("risk_status") ? 0 : 4) : 1]]);
  if (from === "reputation_events" && sql.includes("points_delta")) return result([[530]]);
  if (from === "ledger_transactions" && sql.includes("left join"))
    return result([[id, id, "500", {}, "active", "0"]]);
  if (from === "ledger_transactions") return result([]);
  const cols =
    sql
      .split(" from ")[0]
      .match(/"[^"]+"/g)
      ?.map((s) => s.slice(1, -1)) || [];
  const row = (obj) => cols.map((k) => obj[k] ?? null);
  if (["profiles", "loans", "pool_positions", "lending_pools"].includes(from))
    return result([row({ ...base, full_name: names[role], role })]);
  return result([]);
};
for (const dir of ["film/assets", "film/work", "docs/screenshots"]) mkdirSync(dir, { recursive: true });
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const u = String(input.url ?? input);
  if (u.includes("/accounts/"))
    return Response.json({ balances: [{ asset_type: "native", balance: "640.00" }] });
  if (u.startsWith("https:")) throw new Error("External services disabled for demo");
  return nativeFetch(input, options);
};
const app = require("next")({ dev: false, hostname: "127.0.0.1", port });
await app.prepare();
const server = createServer(app.getRequestHandler()).listen(port, "127.0.0.1");
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const [r, path, file, theme, scroll = 0] of [
    ["", "/", "landing-dark", "dark"],
    ["", "/", "landing", "light"],
    ["", "/auth?role=borrower", "auth", "light"],
    ["borrower", "/dashboard/borrower", "borrower-dashboard-light", "light"],
    ["borrower", "/dashboard/borrower/loans", "request", "light", 224],
    ["borrower", "/dashboard/borrower/repay", "repay", "light", 200],
    ["lender", "/dashboard/lender/marketplace", "marketplace", "dark", 284],
    ["lender", "/dashboard/lender/portfolio", "lender-portfolio-dark", "dark"],
    ["lender", "/dashboard/lender/pools", "pools", "light", 270],
    ["admin", "/dashboard/admin", "admin", "light"],
    ["borrower", "/dashboard/borrower/tasks", "tasks", "light"],
  ]) {
    if (process.argv[2] && file !== process.argv[2]) continue;
    role = r;
    const page = await browser.newPage({
      viewport: { width: 1440, height: 940 },
      deviceScaleFactor: 2,
      reducedMotion: "reduce",
    });
    await page.addInitScript((t) => localStorage.setItem("trustlend-theme", t), theme);
    if (role) {
      const token = await new SignJWT({ role, wallet })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(id)
        .setExpirationTime("3m")
        .sign(new TextEncoder().encode(process.env.SESSION_SECRET));
      await page.context().addCookies([{ url: origin, name: "tl_session", value: token }]);
    }
    await page.route("**/*", (route) => {
      const req = route.request(),
        url = req.url();
      if (url.includes("/accounts/"))
        return route.fulfill({ json: { balances: [{ asset_type: "native", balance: "640.00" }] } });
      if (req.method() === "POST" && req.postData()?.includes("getHealth"))
        return route.fulfill({ json: { jsonrpc: "2.0", id: 1, result: { status: "healthy" } } });
      if (url.startsWith(origin + "/") && !url.includes("/api/")) return route.continue();
      return route.abort();
    });
    await page.goto(origin + path, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(900);
    if (file === "request") {
      const amount = page.locator("input[type=number]").first();
      await amount.fill("500", { timeout: 5000 });
    }
    if (file === "pools") {
      const deposit = page.getByLabel("Deposit amount in XLM", { exact: true });
      await deposit.fill("500");
      await deposit.blur();
    }
    if (scroll) await page.evaluate((n) => scrollTo(0, n), scroll);
    await page.waitForTimeout(450);
    if (role) await page.locator('.desk-main[aria-busy="false"]').waitFor({ timeout: 8000 });
    console.log("Captured", file);
    await page.screenshot({ path: "film/assets/" + file + ".png" });
    if (
      [
        "landing-dark",
        "borrower-dashboard-light",
        "lender-portfolio-dark",
        "admin",
        "marketplace",
        "auth",
      ].includes(file)
    ) {
      await page.screenshot({ path: "docs/screenshots/" + file + ".png", scale: "css" });
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
  await app.close();
}
