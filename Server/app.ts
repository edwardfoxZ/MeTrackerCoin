import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { timingSafeEqual } from "node:crypto";
import { matchesFilterCriteria, parseFilterQuery, FilterQueryError, type FilterCriteria } from "../src/lib/filters";
import { rankMatches } from "../src/lib/ranking";
import type { FilterSummary, Token } from "../src/lib/types";
import { discoverMarket, getMarketToken, getMarketProviderStatus, searchMarket, type MarketDiscovery } from "./market";
import { getSecurityBundle, securityReport, type SecurityBundle } from "./security";

export interface BackendServices {
  discover(): Promise<MarketDiscovery>;
  search(query: string): Promise<Token[]>;
  getToken(chain: string, address: string): Promise<Token | null>;
  getSecurityBundle(chain: string, address: string): Promise<SecurityBundle>;
  securityReport(chain: string, address: string): Promise<unknown>;
}

const defaultServices: BackendServices = {
  discover: discoverMarket,
  search: searchMarket,
  getToken: getMarketToken,
  getSecurityBundle,
  securityReport,
};

const validChain = /^[a-z0-9-]{2,30}$/;
const validAddress = /^[a-zA-Z0-9:_.-]{3,120}$/;
const getIntegerEnv = (key: string, fallback: number, min: number, max: number) => {
  const parsed = Number.parseInt(process.env[key] ?? "", 10);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
};

function asQueryParams(query: unknown): URLSearchParams {
  const params = new URLSearchParams();
  if (!query || typeof query !== "object" || Array.isArray(query)) return params;
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) if (typeof item === "string") params.append(key, item);
    } else if (typeof value === "string") {
      params.append(key, value);
    }
  }
  return params;
}

function tokenMatchesBeforeRisk(token: Token, criteria: FilterCriteria, now: number) {
  return matchesFilterCriteria(token, { ...criteria, hideHighRisk: false }, now);
}

async function mapLimit<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(items.length, Math.max(1, limit)) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      await worker(items[index]!);
    }
  }));
}

async function filterTokens(
  input: Token[],
  criteria: FilterCriteria,
  loadSecurity: BackendServices["getSecurityBundle"],
): Promise<{ tokens: Token[]; summary: FilterSummary }> {
  const now = Date.now();
  // Cheap market filters run first. This reduces paid/free security-provider work substantially.
  const candidates = input.filter((token) => tokenMatchesBeforeRisk(token, criteria, now)).map((token) => ({ ...token }));
  const limit = criteria.hideHighRisk ? getIntegerEnv("RISK_SCAN_LIMIT", 40, 1, 250) : 0;
  const scanTargets = criteria.hideHighRisk ? candidates.slice(0, limit) : [];
  if (scanTargets.length) {
    await mapLimit(scanTargets, getIntegerEnv("RISK_SCAN_CONCURRENCY", 10, 1, 20), async (token) => {
      try {
        const bundle = await loadSecurity(token.chainId, token.address);
        if (bundle.signals) token.securitySignals = bundle.signals;
      } catch {
        // Unknown stays unknown; a missing or failed provider response is never converted to "safe".
      }
    });
  }

  const tokens = candidates.filter((token) => matchesFilterCriteria(token, criteria, now));
  const scanned = scanTargets.length;
  const withProviderData = scanTargets.filter((token) => token.securitySignals != null || token.gmgnRisk != null).length;
  return {
    tokens,
    summary: {
      totalBefore: input.length,
      totalAfter: tokens.length,
      riskScan: {
        requested: criteria.hideHighRisk,
        candidates: criteria.hideHighRisk ? candidates.length : 0,
        scanned,
        withProviderData: Math.min(scanned, withProviderData),
        withoutProviderData: Math.max(0, scanned - withProviderData),
        notScanned: Math.max(0, candidates.length - scanned),
        limit,
      },
    },
  };
}

function isAuthorized(authorization: string | undefined, expected: string): boolean {
  if (!authorization) return false;
  const actual = Buffer.from(authorization);
  const secret = Buffer.from(`Bearer ${expected}`);
  return actual.length === secret.length && timingSafeEqual(actual, secret);
}

function upstreamStatuses(bundle: SecurityBundle) {
  return Object.entries(bundle.providers).map(([source, result]) => ({ source: `security:${source}`, ...result }));
}

export function createApp(options: { services?: Partial<BackendServices>; logger?: boolean } = {}): FastifyInstance {
  const services = { ...defaultServices, ...options.services };
  const app = Fastify({
    logger: options.logger ?? process.env.NODE_ENV !== "test",
    bodyLimit: 64 * 1024,
    requestTimeout: 60_000,
    trustProxy: process.env.TRUST_PROXY === "true",
  });

  const allowedOrigins = new Set((process.env.CORS_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean));
  void app.register(cors, {
    origin(origin, callback) {
      // Server-to-server requests have no Origin header. Browser callers must be explicitly allowlisted.
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error("Origin is not allowlisted."), false);
    },
    methods: ["GET", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    credentials: false,
    maxAge: 600,
  });
  void app.register(rateLimit, {
    max: getIntegerEnv("RATE_LIMIT_MAX", 120, 1, 10_000),
    timeWindow: process.env.RATE_LIMIT_WINDOW || "1 minute",
    allowList: (request) => request.url.split("?", 1)[0] === "/health",
  });

  app.addHook("onRequest", async (request, reply) => {
    if (request.method === "OPTIONS" || request.url.split("?", 1)[0] === "/health") return;
    const secret = process.env.API_SECRET;
    if (secret && !isAuthorized(request.headers.authorization, secret)) {
      return reply.code(401).send({ error: "Unauthorized" });
    }
  });
  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("cache-control", "no-store");
    reply.header("x-content-type-options", "nosniff");
    return payload;
  });

  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "Not found" }));
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof FilterQueryError) return reply.code(400).send({ error: error.message });
    if (error instanceof Error && "validation" in error && Boolean(error.validation)) return reply.code(400).send({ error: "Invalid request parameters." });
    request.log.error({ err: error }, "API request failed");
    return reply.code(502).send({ error: "An upstream data provider failed. Try again shortly.", partial: true });
  });

  app.get("/health", async () => ({
    ok: true,
    service: "MeTrackerCoin API",
    time: new Date().toISOString(),
    providers: getMarketProviderStatus(),
  }));

  app.get("/v1/discover", async (request, reply) => {
    const criteria = parseFilterQuery(asQueryParams(request.query));
    const discovery = await services.discover();
    const filtered = await filterTokens(discovery.tokens, criteria, services.getSecurityBundle);
    const riskScanIncomplete = criteria.hideHighRisk && (filtered.summary.riskScan.withoutProviderData > 0 || filtered.summary.riskScan.notScanned > 0);
    return reply.send({
      ...discovery,
      tokens: filtered.tokens,
      matches: rankMatches(filtered.tokens),
      matchEngine: "heuristic",
      filtering: filtered.summary,
      availableChains: [...new Set(discovery.tokens.map((token) => token.chainId))].sort(),
      partial: discovery.partial || riskScanIncomplete,
      sourceStatus: riskScanIncomplete ? [
        ...discovery.sourceStatus,
        { source: "security:filter-scan", status: "partial", error: "Some candidates had no provider data or were beyond the configured scan limit." },
      ] : discovery.sourceStatus,
      failedSources: riskScanIncomplete ? [
        ...discovery.failedSources,
        { source: "security:filter-scan", status: "partial", error: "Unknown risk signals were not treated as safe." },
      ] : discovery.failedSources,
    });
  });

  app.get("/v1/search", async (request, reply) => {
    const params = asQueryParams(request.query);
    const criteria = parseFilterQuery(params, ["q"]);
    const queryValues = params.getAll("q");
    const query = (queryValues[0] || "").trim();
    if (queryValues.length !== 1 || !query || query.length > 100) return reply.code(400).send({ error: "Query must be 1-100 characters." });
    const tokens = await services.search(query);
    const filtered = await filterTokens(tokens, criteria, services.getSecurityBundle);
    const riskScanIncomplete = criteria.hideHighRisk && (filtered.summary.riskScan.withoutProviderData > 0 || filtered.summary.riskScan.notScanned > 0);
    return reply.send({
      tokens: filtered.tokens,
      filtering: filtered.summary,
      source: "dexscreener",
      partial: riskScanIncomplete,
      sourceStatus: riskScanIncomplete ? [
        { source: "dex:search", status: "fulfilled" },
        { source: "security:filter-scan", status: "partial", error: "Some candidates had no provider data or were beyond the configured scan limit." },
      ] : [{ source: "dex:search", status: "fulfilled" }],
    });
  });

  app.get<{ Params: { chain: string; address: string } }>("/v1/security/:chain/:address", {
    schema: { params: { type: "object", required: ["chain", "address"], additionalProperties: false, properties: {
      chain: { type: "string", pattern: "^[a-z0-9-]{2,30}$" },
      address: { type: "string", pattern: "^[A-Za-z0-9:_.-]{3,120}$" },
    } } },
  }, async (request, reply) => {
    if (request.params.address.includes("..")) return reply.code(400).send({ error: "Invalid chain or address." });
    return services.securityReport(request.params.chain, request.params.address);
  });

  app.get<{ Params: { chain: string; address: string } }>("/v1/token/:chain/:address", {
    schema: { params: { type: "object", required: ["chain", "address"], additionalProperties: false, properties: {
      chain: { type: "string", pattern: "^[a-z0-9-]{2,30}$" },
      address: { type: "string", pattern: "^[A-Za-z0-9:_.-]{3,120}$" },
    } } },
  }, async (request, reply) => {
    const { chain, address } = request.params;
    if (!validChain.test(chain) || !validAddress.test(address) || address.includes("..")) {
      return reply.code(400).send({ error: "Invalid chain or address." });
    }
    const token = await services.getToken(chain, address);
    if (!token) return reply.code(404).send({ error: "No DexScreener pools found for this token." });
    const bundle = await services.getSecurityBundle(chain, address);
    if (bundle.signals) token.securitySignals = bundle.signals;
    const hasProviderData = bundle.signals != null;
    return reply.send({
      token,
      source: "dexscreener",
      partial: !hasProviderData,
      sourceStatus: [
        { source: "dex:token", status: "fulfilled" },
        ...upstreamStatuses(bundle),
      ],
    });
  });

  return app;
}
