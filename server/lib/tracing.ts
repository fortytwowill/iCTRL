/**
 * OpenTelemetry tracing, off by default. Set OTEL_EXPORTER_OTLP_ENDPOINT (and
 * optionally OTEL_SERVICE_NAME) to turn it on: spans then cover every HTTP
 * request and the express routing layer beneath it. Database queries are not
 * covered: the ready-made instrumentation is for `pg`, not `postgres`.
 *
 * Nothing is sampled or exported until the endpoint exists — no collector, no
 * overhead beyond a handful of no-op singletons.
 */
import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { HttpInstrumentation, type HttpInstrumentationConfig } from "@opentelemetry/instrumentation-http";
import { ExpressInstrumentation } from "@opentelemetry/instrumentation-express";

/**
 * Emailed links carry a sign-in, confirmation or reset token, or an invitation id, in the
 * query or as the last path segment. Whoever reads traces must not be able to use one, so
 * spans keep the path without those segments and no query at all.
 */
const withoutLinkSecrets: HttpInstrumentationConfig["startIncomingSpanHook"] = ({ url = "" }) => ({
  "url.path": url.replace(/\?.*/s, "").replace(/\/(reset-password|invitations)\/[^/]+/gi, "/$1/REDACTED"),
  "url.query": undefined,
});

export function startTracing(): void {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  if (!endpoint) return;

  const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter({ url: `${endpoint.replace(/\/$/, "")}/v1/traces` }),
    instrumentations: [new HttpInstrumentation({ startIncomingSpanHook: withoutLinkSecrets }), new ExpressInstrumentation()],
  });
  sdk.start();
  console.log(`OpenTelemetry tracing exporting to ${endpoint}`);
}
