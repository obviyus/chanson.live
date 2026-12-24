import type { State } from "../state";

const web = (name: string) => new URL(`../web/${name}`, import.meta.url).pathname;

/** Addresses change with the content, so browsers can keep the files forever. */
const files = [...new Bun.Glob("*.{woff2,webp,svg,jpg,png}").scanSync(web(""))];
const versions = await Promise.all(files.map(async (name) =>
  [`/${name}`, `/${name}?${Bun.hash(await Bun.file(web(name)).bytes()).toString(36)}`] as const));
const versioned = (html: string) => versions.reduce((text, [from, to]) => text.replaceAll(from, to), html);

/** Styles and script go inside the page, so one request is enough to use it. */
async function build(name: "radio" | "admin") {
  const { outputs } = await Bun.build({
    entrypoints: [web(`${name}.css`), web(`${name}.ts`)], minify: true, external: ["*.woff2", "*.webp"],
  });
  const text = async (type: string) => (await outputs.find((output) => output.type.startsWith(type))!.text()).trim();
  const [css, js, html] = await Promise.all([text("text/css"), text("text/javascript"), Bun.file(web(`${name}.html`)).text()]);
  const hash = new Bun.CryptoHasher("sha256").update(js).digest("base64");
  const page = versioned(html.replace(/\n\s*/g, "\n").replace("<!-- style -->", () => `<style>${css}</style>`))
    .replace("<!-- script -->", () => `<script type="module">${js}</script>`);
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-cache",
    // Only this page's own script may run. Cloudflare adds its analytics script.
    "Content-Security-Policy": [
      "default-src 'none'", `script-src 'sha256-${hash}' https://static.cloudflareinsights.com`, "style-src 'unsafe-inline'",
      "font-src 'self'", "img-src 'self' data:", "connect-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
    ].join("; "),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
  return { page, headers };
}

const [radio, admin] = await Promise.all([build("radio"), build("admin")]);

/** The current song and queue are already in the page, so they show in the first paint. */
export function radioPage(state: State): Response {
  const json = JSON.stringify(state).replaceAll("<", "\\u003c");
  return new Response(radio.page.replace("<!-- state -->", () => json), { headers: radio.headers });
}

export const adminPage = () => new Response(admin.page, { headers: admin.headers });

const asset = (name: string) => () =>
  new Response(Bun.file(web(name)), { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
export const assets = Object.fromEntries(files.map((name) => [`/${name}`, asset(name)]));
