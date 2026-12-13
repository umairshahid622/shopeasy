FROM nginx:1.27-alpine

ARG APP_VERSION=v1
ENV APP_VERSION=${APP_VERSION}

RUN rm -f /etc/nginx/conf.d/default.conf

COPY nginx.conf /etc/nginx/nginx.conf
COPY public /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/health/nginx || exit 1
