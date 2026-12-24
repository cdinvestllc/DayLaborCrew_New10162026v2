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
    // Preserve existing browser-facing CRA variable names during the migration.
    // Only VITE_* and REACT_APP_* variables are exposed to client code.
    envPrefix: ["VITE_", "REACT_APP_"],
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
