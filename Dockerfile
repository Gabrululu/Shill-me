# Verifier + gasless sponsor for Shill me. Secrets come from the platform's environment, never the image.
FROM node:24.22.2-bookworm-slim

ENV NODE_ENV=production
WORKDIR /srv
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY app/package.json app/package.json
RUN pnpm install --frozen-lockfile --prod --filter shill-me

COPY agent agent
COPY scripts/runtime.ts scripts/runtime.ts
COPY shared shared

USER node
# The image runs the service with node directly. If a platform still starts it through pnpm,
# skip pnpm's pre-run install check, which fails because root installed the dependencies.
# Evidence defaults to /tmp (lost on restart). On Railway, mount a volume at /data and set
# SHILL_ME_EVIDENCE_DIR=/data/evidence (plus RAILWAY_RUN_UID=0 so the volume is writable).
ENV PORT=8080 SHILL_ME_AGENT_LOG=/tmp/agent-log.json SHILL_ME_EVIDENCE_DIR=/tmp/evidence \
    pnpm_config_verify_deps_before_run=false npm_config_verify_deps_before_run=false
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "agent/service.ts"]
