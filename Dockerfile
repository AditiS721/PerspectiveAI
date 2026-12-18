FROM node:24-bookworm-slim AS ui
WORKDIR /app
COPY package*.json index.html vite.config.mjs tsconfig.json ./
COPY src src
COPY public public
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm ci && npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
COPY requirements.txt .
COPY api api
COPY --from=ui /app/dist dist
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export PIP_CERT=/run/secrets/ca; fi; pip install --no-cache-dir -r requirements.txt && useradd -m studio && mkdir /data && chown studio /data
RUN chmod -R a+rX /app/api /app/dist
USER studio
ENV DATABASE=/data/studio.sqlite
EXPOSE 8100
CMD ["uvicorn","api.main:app","--host","0.0.0.0","--port","8100"]
