FROM node:22-bookworm-slim
# ffmpeg reads and trims audio. yt-dlp is only used while DAWBOT_YOUTUBE isn't 0.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates \
 && python3 -m venv /opt/yt-dlp \
 && /opt/yt-dlp/bin/pip install --no-cache-dir "yt-dlp[default]" \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY *.mjs coach-schema.json ./
ENV HOST=0.0.0.0 PORT=8787 DAWBOT_DATA_DIR=/data YTDLP_PATH=/opt/yt-dlp/bin/yt-dlp
EXPOSE 8787
CMD ["node", "proxy.mjs"]
