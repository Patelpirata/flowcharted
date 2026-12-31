FROM node:26-alpine
WORKDIR /app
COPY server.js charts.js example.json package.json ./
COPY public ./public
RUN chmod -R a+rX /app
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO /dev/null "http://127.0.0.1:${PORT:-8090}/" || exit 1
# Docker creates a missing data folder as root. Hand it to the "node" user, then run the app as that user.
# In rootless Docker, "root" in here is already just the person who runs Docker, so the files stay theirs.
CMD ["sh", "-c", "D=${DATA_DIR:-/data}; mkdir -p $D; if grep -q '^ *0 *0 ' /proc/self/uid_map; then chown -R node:node $D; exec su node -s /bin/sh -c 'exec node server.js'; fi; chown -R 0:0 $D; exec node server.js"]
