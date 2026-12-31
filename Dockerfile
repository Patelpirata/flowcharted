FROM node:26-alpine
LABEL org.opencontainers.image.source=https://github.com/Patelpirata/flowcharted
WORKDIR /app
# Readable by every user, whatever the permissions on the machine that built it. With no RUN step, one computer can build for all kinds.
COPY --chmod=755 server.js charts.js example.json package.json ./
COPY --chmod=755 public ./public
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO /dev/null "http://127.0.0.1:${PORT:-8090}/" || exit 1
# Docker creates a missing data folder as root. Hand it to the "node" user, then run the app as that user.
# In rootless Docker, "root" in here is already just the person who runs Docker, so the files stay theirs.
CMD ["sh", "-c", "D=${DATA_DIR:-/data}; mkdir -p $D; if grep -q '^ *0 *0 ' /proc/self/uid_map; then chown -R node:node $D; exec su node -s /bin/sh -c 'exec node server.js'; fi; chown -R 0:0 $D; exec node server.js"]
