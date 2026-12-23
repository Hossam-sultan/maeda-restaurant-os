FROM node:22-alpine
WORKDIR /app
COPY . .
ENV MAEDA_DB=/data/maeda.db PORT=3000
VOLUME ["/data"]
EXPOSE 3000
CMD ["node","--no-warnings","src/server.js"]
