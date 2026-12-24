FROM oven/bun:1.5.0 AS build
WORKDIR /app
COPY package.json bun.lock tsconfig.json ./
RUN bun install --frozen-lockfile
COPY app ./app
RUN bun build --compile --aot --outfile=server app/server/index.ts

FROM gcr.io/distroless/cc-debian13
WORKDIR /app
COPY --from=build /app/server /app/node_modules/mediasoup/worker/out/Release/mediasoup-worker ./
COPY app/web ./app/web
ENV NODE_ENV=production MEDIASOUP_WORKER_BIN=/app/mediasoup-worker
CMD ["./server"]
