FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server.js ./
RUN mkdir -p /data
ENV DATABASE_PATH=/data/ai-call-cloud.db
EXPOSE 3000
CMD ["npm", "start"]
