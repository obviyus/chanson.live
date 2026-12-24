import { normalizeYouTubeUrl } from "../youtube";
import { ADMIN_PAGE_HTML } from "./admin-page";
import { APP_PAGE_HTML } from "./app-page";
import { ADMIN_TOKEN, PORT, PROVIDER_TOKEN, STUN_URLS } from "./config";
import { addToBlacklist, ensureTrack, getBlacklist, getTrack, isBlacklisted, removeFromBlacklist } from "./db";
import { closeListener, onListenerMessage, openListener, type ListenerData } from "./listeners";
import { startStream } from "./mediasoup";
import { closeProvider, onProviderMessage, openProvider, providerStatus, requestNext, type ProviderData } from "./provider";
import { cached, listCached } from "./songs";
import { dropSong, enqueue, nextPacket, nowPlaying, queue, skip } from "./station";

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const html = (page: string) => new Response(page, { headers: { "Content-Type": "text/html" } });
const favicon = () => new Response(Bun.file(new URL("./assets/favicon.svg", import.meta.url)), {
  headers: { "Cache-Control": "public, max-age=31536000, immutable" },
});
const readJson = (req: Request) => req.json().catch(() => ({})) as Promise<Record<string, string | undefined>>;

function hasToken(req: Request, token: string): boolean {
  return token !== "" && req.headers.get("Authorization") === `Bearer ${token}`;
}

function admin<R extends Request>(handler: (req: R) => Response | Promise<Response>) {
  return (req: R) => (hasToken(req, ADMIN_TOKEN) ? handler(req) : fail("unauthorized", 401));
}

async function requestSong(req: Request): Promise<Response> {
  const { url, requested_by } = await readJson(req);
  const video = normalizeYouTubeUrl(url ?? "");
  if (!video) return fail("Invalid YouTube URL");
  if (isBlacklisted(video.id)) return fail("This track is blacklisted");
  if (!cached.has(video.id) && !providerStatus().ready) return fail("Audio provider offline");
  const track = ensureTrack(video.id, video.url);
  enqueue(track, requested_by ?? null);
  requestNext();
  return Response.json({ ok: true, track });
}

async function blacklistSong(req: Request): Promise<Response> {
  const { url, source_id, reason } = await readJson(req);
  const video = normalizeYouTubeUrl(url?.trim() || source_id || "");
  if (!video) return fail("Invalid YouTube URL");
  const entry = addToBlacklist(video.id, url ? video.url : null, reason?.trim() || null);
  dropSong(video.id);
  return Response.json({ ok: true, entry });
}

function listCache(): Response {
  const blacklist = new Set(getBlacklist().map((entry) => entry.source_id));
  return Response.json({
    items: listCached().map((file) => {
      const track = getTrack(file.source_id);
      return {
        ...file,
        source_url: track?.source_url ?? null,
        title: track?.title ?? "Unknown",
        uploader: track?.uploader ?? null,
        duration_sec: track?.duration_sec ?? null,
        blacklisted: blacklist.has(file.source_id),
      };
    }),
  });
}

type SocketData = ListenerData | ProviderData;

function upgrade(req: Request, server: Bun.Server<SocketData>, data: SocketData): Response | undefined {
  return server.upgrade(req, { data }) ? undefined : new Response("WebSocket upgrade failed", { status: 400 });
}

function isProvider(ws: Bun.ServerWebSocket<SocketData>): ws is Bun.ServerWebSocket<ProviderData> {
  return ws.data.role === "provider";
}

const server = Bun.serve<SocketData>({
  port: PORT,
  routes: {
    "/": () => html(APP_PAGE_HTML),
    "/admin": () => html(ADMIN_PAGE_HTML),
    "/favicon.svg": favicon,
    "/favicon.ico": favicon,
    "/health": () => new Response("ok"),
    "/ws": (req: Request, server: Bun.Server<SocketData>) => upgrade(req, server, { role: "listener" }),
    "/provider": (req: Request, server: Bun.Server<SocketData>) => hasToken(req, PROVIDER_TOKEN)
      ? upgrade(req, server, { role: "provider", seen: Date.now() })
      : new Response("Unauthorized", { status: 401 }),
    "/api/config": () => Response.json({ ice_servers: [{ urls: STUN_URLS }], provider: providerStatus() }),
    "/api/queue": { GET: () => Response.json({ queue }), POST: requestSong },
    "/api/now-playing": () => Response.json({ now_playing: nowPlaying() }),
    "/api/skip": {
      POST: () => {
        skip();
        return Response.json({ ok: true });
      },
    },
    "/api/admin/cache": admin(listCache),
    "/api/admin/blacklist": { GET: admin(() => Response.json({ blacklist: getBlacklist() })), POST: admin(blacklistSong) },
    "/api/admin/blacklist/:id": {
      DELETE: admin((req: Bun.BunRequest<"/api/admin/blacklist/:id">) => {
        removeFromBlacklist(req.params.id);
        return Response.json({ ok: true });
      }),
    },
  },
  fetch: () => new Response("Not Found", { status: 404 }),
  websocket: {
    open(ws) {
      if (isProvider(ws)) return openProvider(ws);
      openListener(ws as Bun.ServerWebSocket<ListenerData>, [
        { type: "queue_update", queue }, { type: "now_playing", track: nowPlaying() }, providerStatus(),
      ]);
    },
    message(ws, message) {
      if (isProvider(ws)) return onProviderMessage(ws, message);
      void onListenerMessage(ws as Bun.ServerWebSocket<ListenerData>, String(message));
    },
    close(ws) {
      if (isProvider(ws)) closeProvider(ws);
      else closeListener(ws as Bun.ServerWebSocket<ListenerData>);
    },
  },
});

startStream(nextPacket);
console.log(`[server] listening on http://localhost:${server.port}`);
