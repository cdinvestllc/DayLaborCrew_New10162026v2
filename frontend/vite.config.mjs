import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

function healthCheckPlugin() {
  const startedAt = Date.now();
  let state = "healthy";

  return {
    name: "daylaborcrew-health-check",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url || "/").split("?")[0];
        const routes = new Set([
          "/health",
          "/health/simple",
          "/health/ready",
          "/health/live",
          "/health/errors",
          "/health/stats",
        ]);
        if (!routes.has(pathname)) return next();

        const uptimeMs = Date.now() - startedAt;
        const payload = {
          state,
          isHealthy: state === "healthy",
          hasCompiled: true,
          errorCount: 0,
          warningCount: 0,
          uptimeSeconds: Math.floor(uptimeMs / 1000),
          nodeVersion: process.version,
          platform: os.platform(),
          arch: os.arch(),
          cpus: os.cpus().length,
          memory: process.memoryUsage(),
          systemMemory: { total: os.totalmem(), free: os.freemem() },
        };

        if (pathname === "/health/simple") {
          res.statusCode = 200;
          res.end("OK");
          return;
        }
        if (pathname === "/health/live") {
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ alive: true, timestamp: new Date().toISOString() }));
          return;
        }
        if (pathname === "/health/ready") {
          res.statusCode = state === "healthy" ? 200 : 503;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ready: state === "healthy", state }));
          return;
        }
        if (pathname === "/health/errors") {
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ errorCount: 0, warningCount: 0, errors: [], warnings: [], state }));
          return;
        }
        if (pathname === "/health/stats") {
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ totalCompiles: 0, averageCompileTime: null, lastCompileDuration: null, serverUptimeMs: uptimeMs }));
          return;
        }

        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({
          status: state,
          timestamp: new Date().toISOString(),
          uptimeSeconds: payload.uptimeSeconds,
          vite: { state, isHealthy: payload.isHealthy, hasCompiled: true, errors: 0, warnings: 0 },
          server: {
            nodeVersion: payload.nodeVersion,
            platform: payload.platform,
            arch: payload.arch,
            cpus: payload.cpus,
            memory: payload.memory,
            systemMemory: payload.systemMemory,
          },
          environment: process.env.NODE_ENV || "development",
        }));
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, frontendRoot, "");
  const plugins = [react()];

  if (env.ENABLE_HEALTH_CHECK === "true") {
    plugins.push(healthCheckPlugin());
  }

  return {
    root: frontendRoot,
    envDir: frontendRoot,
    // Vite's default VITE_ prefix is the only automatically exposed prefix.
    // Explicitly bridge only the three known public legacy names; arbitrary
    // REACT_APP_* values (including accidentally misnamed secrets) stay server-side.
    define: {
      "import.meta.env.REACT_APP_BACKEND_URL": JSON.stringify(env.VITE_BACKEND_URL || env.REACT_APP_BACKEND_URL || ""),
      "import.meta.env.REACT_APP_PAYPAL_CLIENT_ID": JSON.stringify(env.VITE_PAYPAL_CLIENT_ID || env.REACT_APP_PAYPAL_CLIENT_ID || ""),
      "import.meta.env.REACT_APP_VAPID_PUBLIC_KEY": JSON.stringify(env.VITE_VAPID_PUBLIC_KEY || env.REACT_APP_VAPID_PUBLIC_KEY || ""),
    },
    plugins,
    resolve: {
      alias: {
        "@": path.resolve(frontendRoot, "src"),
      },
    },
    server: {
      host: "0.0.0.0",
      port: 3000,
      strictPort: false,
    },
    preview: {
      host: "0.0.0.0",
      port: 4173,
    },
    build: {
      outDir: "build",
      emptyOutDir: true,
      sourcemap: false,
    },
  };
});
