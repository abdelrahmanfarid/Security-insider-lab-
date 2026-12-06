// Full-page screenshots of the dashboard in light and dark mode (for the report).
// Run through ./screenshots.sh, which starts it in the Playwright image.
import { chromium } from "playwright";

const url = process.env.URL ?? "http://localhost:8080";
const out = process.env.OUT ?? "/out";
const browser = await chromium.launch();
for (const theme of ["light", "dark"]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Live flows classified");
  await page.waitForTimeout(1500); // let every panel finish its first poll
  await page.screenshot({ path: `${out}/dashboard-${theme}.png`, fullPage: true });
  console.log(`saved ${out}/dashboard-${theme}.png`);
  await page.close();
}
await browser.close();
