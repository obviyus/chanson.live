FROM oven/bun:1.5.0
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY app ./app
ENV NODE_ENV=production
CMD ["bun", "app/server/index.ts"]
