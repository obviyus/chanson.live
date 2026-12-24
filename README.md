# chanson.live

Shared low-latency radio. Paste a YouTube link, and everyone listening hears it together.

## How it works

```
 home                          server                              listeners
┌────────────┐  original Opus ┌─────────────────────────────────┐  WebRTC  ┌──────────┐
│ downloader │ ─────────────▶ │ station: one packet every 20 ms │ ───────▶ │ browsers │
│  (yt-dlp)  │ ◀───────────── │ queue, cache, web page          │          └──────────┘
└────────────┘  "need song X, └─────────────────────────────────┘
                 from byte N"
```

- **The downloader runs at home**, because YouTube blocks most server addresses. It fetches YouTube's original Opus audio and sends it on as it arrives, so a song starts before its download ends.
- **The server never re-encodes.** It reads Opus packets out of the file and sends one every 20 ms into a single [mediasoup](https://mediasoup.org) stream that stays open forever. Songs follow each other without a gap.
- **Nothing waits.** A song that is still downloading never holds up the queue. With nothing requested, cached songs play in a shuffled order, and a request interrupts them.
- **Cuts heal themselves.** The downloader reconnects, and the server tells it which byte to continue from.
- **Play is instant.** The server sends the page, its styles, its script and the current song in one response, and connects the audio before anyone presses Play. No sound is sent until then.

## Run it

Needs [Bun](https://bun.sh). The downloader also needs [uv](https://docs.astral.sh/uv/), which it uses to run the newest `yt-dlp`.

```bash
bun install

# Server
PROVIDER_TOKEN=secret bun run dev        # http://localhost:3000

# Downloader
PROVIDER_TOKEN=secret BROADCASTER_URL=http://localhost:3000 bun run provider
```

### Production

On the server, put the settings below in `.env` and run `docker compose up -d --build`. The UDP port range must be open.

At home, keep `bun run provider` running with something that always restarts it, such as systemd (`Restart=always`) or launchd (`KeepAlive`).

## Settings

| Server | Default | |
|---|---|---|
| `PROVIDER_TOKEN` | none | Password the downloader connects with |
| `ADMIN_TOKEN` | `PROVIDER_TOKEN` | Password for the lock icon: skip, reorder, remove and ban songs |
| `PORT` | `3000` | Web page and API |
| `MEDIASOUP_ANNOUNCED_IP` | looked up | Public address browsers send to |
| `MEDIASOUP_LISTEN_IP` | `0.0.0.0` | |
| `RTC_MIN_PORT`, `RTC_MAX_PORT` | `10000`, `20000` | UDP ports for listeners |
| `CACHE_MAX_BYTES` | 5 GB | The oldest songs are deleted above this |
| `DATA_DIR`, `DOWNLOAD_DIR` | `./data`, `./downloads` | |

| Downloader | Default | |
|---|---|---|
| `BROADCASTER_URL` | none | Address of the server |
| `PROVIDER_TOKEN` | none | Same as on the server |
| `YT_DLP` | newest, through `uvx` | Command that runs `yt-dlp` |

## Tests

```bash
bun run test
```

They run the real server and downloader against a stand-in for `yt-dlp`, and cut the connection, kill the downloader and restart the server in the middle of a song.

## Fonts

[Covered By Your Grace](https://fonts.google.com/specimen/Covered+By+Your+Grace) and [Michroma](https://fonts.google.com/specimen/Michroma), cut down to the letters the page needs. Both are under the SIL Open Font License.
