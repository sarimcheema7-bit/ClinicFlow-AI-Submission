FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm ci --omit=dev --no-audit --no-fund
COPY . .
RUN npm run build
USER node
CMD ["node","server.js"]
