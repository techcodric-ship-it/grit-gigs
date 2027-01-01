import express, { type Express, type Request, type Response, type NextFunction } from "express";
import compression from "compression";
import cors from "cors";
import rateLimit from "express-rate-limit";
import pinoHttp from "pino-http";
import path from "path";
import { fileURLToPath } from "url";
import router from "./routes";
import { logger } from "./lib/logger";
import { gritscoreRouter } from "./gritscore/router";
import { makeGritScorePages, makeScorePage } from "./gritscore/pages";
import { metaPixelScript } from "./lib/meta-pixel-script";
import { sensitiveUploadsGuard, signedFileHandler } from "./lib/sensitive-file-routes";
import { corsOriginOption } from "./lib/cors-origins";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app: Express = express();

app.set("trust proxy", 2);
// Auth-adjacent GETs must never be cached or revalidated by 304 — a pinned
// stale 401 makes signed-in gates show "Sign in" forever. Disable ETags and
// serve the API no-store.
app.disable("etag");
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, private");
  res.removeHeader("ETag");
  next();
});

// Canonical host: the Google OAuth callback is registered on www, so a session
// created there is invisible to a page opened on the bare apex (localStorage
// and postMessage are per-origin). 308 keeps method + query string intact.
app.use((req, res, next) => {
  const host = (req.headers.host ?? "").split(":")[0].toLowerCase();
  if (host === "gritandgigs.in") {
    res.redirect(308, `https://www.gritandgigs.in${req.originalUrl}`);
    return;
  }
  next();
});

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

app.use(
  cors({
    origin: corsOriginOption(),
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  }),
);
app.use(compression());
app.use(express.json({
  limit: "10mb",
  // Razorpay signs the exact raw bytes; keep them for webhook verification.
  verify: (req, _res, buf) => { (req as { rawBody?: Buffer }).rawBody = buf; },
}));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Rate limiting — 500 requests/min for API, 200 for everything else
// Register the general limiter first with a skip function for /api routes
app.use(rateLimit({ windowMs: 60 * 1000, max: 200, standardHeaders: true, legacyHeaders: false, skip: (req) => req.path.startsWith("/api") }));
app.use("/api", rateLimit({ windowMs: 60 * 1000, max: 500, standardHeaders: true, legacyHeaders: false }));

// Request timeout — 30s for API, 2min for static files
app.use("/api", (_req, _res, next) => { _req.setTimeout(30000); next(); });

// Serve uploaded files — with noindex to block Google Images
const rootDir = path.resolve(__dirname, "..");
app.use("/uploads", (_req, res, next) => {
  res.set("X-Robots-Tag", "noindex");
  // User uploads are served from the app origin, where session tokens live in
  // localStorage. Sandbox + nosniff stop an uploaded .html/.svg from running
  // script in this origin when opened directly (embedded <img> use is
  // unaffected).
  res.set("Content-Security-Policy", "default-src 'none'; sandbox");
  res.set("X-Content-Type-Options", "nosniff");
  next();
});
// Sensitive folders (kyc/resumes/gritscore proof) are auth-checked before
// static serving; signed short-lived URLs are the normal viewing route.
app.use("/uploads", sensitiveUploadsGuard);
app.use("/uploads", express.static(path.join(rootDir, "uploads")));
app.get("/api/files/view", signedFileHandler);

// GritScore — MUST mount before `app.use("/api", router)`: routes/index.ts
// ends in a terminal 404 catch-all that never calls next(), so mounting it
// after would make every /api/gritscore/* route answer "Route not found".
app.use("/api/gritscore", gritscoreRouter);
app.use("/api", router);

// Serve frontend static files (public/ folder next to server)
const publicPath = path.join(rootDir, "public");

// Clean URL redirect — redirect .html to extensionless URL BEFORE static serves it
app.use((req, res, next) => {
  if (req.path.endsWith(".html")) {
    const clean = req.path.replace(/\.html$/, "");
    const qs = req.url.includes("?") ? req.url.substring(req.url.indexOf("?")) : "";
    res.redirect(301, clean + qs);
    return;
  }
  next();
});

app.get("/dashboard/orders/:id", (req, res) => {
  res.redirect(302, "/orders.html?id=" + encodeURIComponent(String(req.params.id)));
});
app.get("/dashboard/orders", (_req, res) => {
  res.redirect(302, "/orders.html");
});
app.get("/dashboard/:tab", (req, res) => {
  res.redirect(302, "/dashboard.html?tab=" + encodeURIComponent(String(req.params.tab)));
});
app.get("/services/:_id", (_req, res) => {
  res.redirect(302, "/explore");
});
// Gig/project marketplace pages are retired — send old links to Explore.
app.get(["/projects", "/projects/:_id", "/freelance"], (_req, res) => {
  res.redirect(302, "/explore");
});
app.get(
  [
    "/hire-developer-india",
    "/hire-logo-designer-india",
    "/hire-video-editor-india",
    "/hire-digital-marketer-india",
    "/hire-data-analyst-india",
    "/hire-business-consultant-india",
  ],
  (_req, res) => {
    res.redirect(302, "/explore");
  },
);
// Spotlight boosting is retired; old explainer links land on the feed.
app.get(["/spotlight-boost", "/spotlight"], (_req, res) => {
  res.redirect(302, "/feed");
});

// Meta pixel loader. Served from the app origin so the pixel id comes from
// config instead of an inline snippet in every page, and so a single place
// owns PageView. Registered before static so it can never be shadowed by a
// public/js file. Short cache: a pixel id change must take effect quickly.
app.get("/js/meta-pixel.js", (_req, res) => {
  res.type("application/javascript");
  res.set("Cache-Control", "public, max-age=300");
  res.send(metaPixelScript());
});

// Prep is retired. Any old link or bookmark lands on GritScore instead of the
// SPA fallback, which would otherwise serve index.html for /prep and confuse
// crawlers with a soft 404.
app.use("/prep", (_req, res) => {
  res.redirect(301, "/gritscore");
});

// GritScore pages: /gritscore, /gritscore/admin, /gritscore/referee, and the
// public /score/:slug shell with server-injected Open Graph tags. Both must be
// registered before express.static so the shell is never served untagged.
app.use("/gritscore", makeGritScorePages(publicPath));
app.get("/score/:slug", makeScorePage(publicPath));

// Retired pre-PULSE keyword routes: permanent redirect so search engines
// replace old barter sitelinks with current PULSE pages.
app.get(["/barter", "/skill-exchange", "/skill-swap", "/chain"], (_req, res) => {
  res.redirect(301, "/how-it-works");
});
app.get("/proof-score", (_req, res) => {
  res.redirect(301, "/gritscore");
});

// PULSE is the live platform home (index page).
app.get(["/", "/index.html", "/pulse", "/pulse.html"], (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
  res.sendFile(path.join(publicPath, "pulse.html"));
});

app.use(express.static(publicPath, {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith(".html")) {
      res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    } else if (filePath.endsWith(".css") || filePath.endsWith(".js")) {
      res.setHeader("Cache-Control", "public, max-age=86400");
    }
  },
}));

// Clean URL fallback — serve .html for extensionless requests
app.use((req, res, next) => {
  if (req.path.startsWith("/api") || req.path.includes(".") || req.path === "/") return next();
  const htmlPath = path.join(publicPath, req.path + ".html");
  res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
  res.sendFile(htmlPath, (err) => {
    if (err) next();
  });
});

// SPA fallback — PULSE index for any non-API route
app.use((req, res) => {
  if (req.path.startsWith("/api")) {
    res.status(404).json({ success: false, message: "Route not found" });
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
  res.sendFile(path.join(publicPath, "pulse.html"));
});

// Global JSON error handler — must be last, after all routes
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  logger.error({ err, url: req.url, method: req.method }, "Unhandled error");
  const status = (err as { status?: number; statusCode?: number }).status
    ?? (err as { statusCode?: number }).statusCode
    ?? 500;
  const safe = (() => {
    if (status < 500) return err.message;
    if (err.message === "Insufficient balance") return err.message;
    return "Something went wrong. Please try again.";
  })();
  res.status(status).json({ success: false, message: safe });
});

export default app;
