FROM node:22-alpine
WORKDIR /app
COPY . .
RUN npm install
ENV VITE_API_URL=${VITE_API_URL:-http://localhost:4000}
RUN npm run build
EXPOSE 5173
CMD ["npx", "vite", "preview", "--host", "--port", "5173"]
