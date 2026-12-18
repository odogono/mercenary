# The Woodpecker CI image: Bun, Node, Git and Playwright's Chromium with its
# system libraries. Node is here because Playwright's runner, and the
# `node:module` hooks in web/playwright.config.ts, run on it.
#
#   docker build -t mercenary-ci:2026-12-18 tools/ci
#
# Bump the tag in .woodpecker/*.yaml when this changes. Keep Bun in step with
# .github/workflows and Playwright with web/bun.lock.
FROM oven/bun:1.4.3 AS bun
FROM node:24-bookworm-slim

COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s bun /usr/local/bin/bunx

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates git unzip \
    && rm -rf /var/lib/apt/lists/*

ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN bunx playwright@1.62.1 install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/* /root/.bun/install/cache
