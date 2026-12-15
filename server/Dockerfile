FROM node:20-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      libreoffice-writer libreoffice-calc libreoffice-impress \
      fonts-noto-core fonts-dejavu fonts-liberation \
    && apt-get clean && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json server.mjs ./
RUN useradd -m conv
USER conv
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server.mjs"]
