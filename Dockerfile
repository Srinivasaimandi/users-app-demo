# Use Node.js official image
FROM node:24

# Set working directory
WORKDIR /app

# Copy package.json files
COPY package*.json ./

# Install dependencies
RUN npm ci --omit=dev

# Copy source code
COPY . .

# The app listens on PORT (default 9899)
ENV PORT=9899
EXPOSE 9899

# Healthy once /api/health answers; uses Node's built-in fetch, so no curl needed
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:' + process.env.PORT + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Command to run the app
CMD ["node", "index.js"]
