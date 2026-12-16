FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498 AS server
# ابزار نصب از خروجی سرور حذف می‌شود. نصب روی میزبان تولید انجام نمی‌شود.
RUN rm -rf /usr/local/lib/node_modules/npm /opt/yarn-* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
COPY node_modules ./node_modules
USER 1000:1000
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 WEB_CONCURRENCY=1
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=4s --start-period=20s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:8080/live',{signal:AbortSignal.timeout(2500)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

FROM server AS core
ENV BOOMELK_RUNTIME_ONLY=1 BOOMELK_COMPONENT=core
COPY apps/server/dist/main.js ./main.mjs
CMD ["node","main.mjs"]

FROM server AS ai
COPY apps/server/dist/ai/main.js ./ai.mjs
CMD ["node","ai.mjs"]

FROM nginx:stable-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce AS static
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client
USER 101:101
EXPOSE 8080
ENTRYPOINT ["nginx","-g","daemon off;"]
HEALTHCHECK --interval=15s --timeout=4s --start-period=10s --retries=3 CMD ["wget","-q","--spider","http://127.0.0.1:8080/"]

FROM static AS site
COPY site /public
COPY conf/site.conf /etc/nginx/nginx.conf

FROM static AS web
COPY web /public
COPY conf/web.conf /etc/nginx/nginx.conf

FROM static AS admin
COPY admin /public
COPY conf/admin.conf /etc/nginx/nginx.conf
