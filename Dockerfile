# The tracker as a long-running container: checks the tournaments every pollSeconds, keeps the
# database in /data, and (with PUBLISH_REPO and PUBLISH_TOKEN set) saves the standings to the
# repo's data branch, which deploys the site. See "Run in Docker" in the README.
FROM node:22-alpine
ENV NODE_ENV=production \
    NODE_NO_WARNINGS=1 \
    DB_PATH=/data/tracker.sqlite \
    OUT_DIR=/data/public
WORKDIR /app
COPY package.json config.json ./
COPY src ./src
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
CMD ["node", "src/tracker.mjs"]
