const env = Bun.env;
const list = (value: string | undefined) => (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export const PORT = Number(env.PORT ?? 3000);
export const DATA_DIR = env.DATA_DIR ?? "./data";
export const DOWNLOAD_DIR = env.DOWNLOAD_DIR ?? "./downloads";
export const CACHE_MAX_BYTES = Number(env.CACHE_MAX_BYTES ?? 5 * 1024 ** 3);

export const PROVIDER_TOKEN = (env.PROVIDER_TOKEN ?? "").trim();
export const ADMIN_TOKEN = (env.ADMIN_TOKEN ?? "").trim() || PROVIDER_TOKEN;

const production = env.NODE_ENV === "production";
export const LISTEN_IP = production ? env.MEDIASOUP_LISTEN_IP || "0.0.0.0" : "127.0.0.1";
/** The address browsers send to. Looked up when not configured. */
export const ANNOUNCED_IP = production
  ? env.MEDIASOUP_ANNOUNCED_IP || (await (await fetch("https://ipv4.icanhazip.com")).text()).trim()
  : undefined;
export const RTC_MIN_PORT = Number(env.RTC_MIN_PORT ?? 10000);
export const RTC_MAX_PORT = Number(env.RTC_MAX_PORT ?? 20000);
const stun = list(env.STUN_URLS);
export const STUN_URLS = stun.length ? stun : ["stun:stun.l.google.com:19302"];
