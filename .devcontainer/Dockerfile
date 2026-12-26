FROM mcr.microsoft.com/devcontainers/base:bookworm

# Chromium and FFmpeg for browser, media, and UI validation.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git openssl build-essential pkg-config chromium chromium-driver ffmpeg libnss3 libatk1.0-0 libatk-bridge2.0-0 libx11-xcb1 libxcomposite1 libxdamage1 libxrandr2 libgbm1 libasound2 libgtk-3-0 && rm -rf /var/lib/apt/lists/*

ENV CHROME_BIN=/usr/bin/chromium
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
