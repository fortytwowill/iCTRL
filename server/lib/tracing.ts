/**
 * OpenTelemetry tracing, off by default. Set OTEL_EXPORTER_OTLP_ENDPOINT (and
 * optionally OTEL_SERVICE_NAME) to turn it on: spans then cover every HTTP
 * request, the express routing layer beneath it, and each Postgres query, so
 * a slow route can be attributed to its database time or an external call.
 *
 * Nothing is sampled or exported until the endpoint exists — no collector, no
 * overhead beyond a handful of no-op singletons.
 */
import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { ExpressInstrumentation } from "@opentelemetry/instrumentation-express";
import { PgInstrumentation } from "@opentelemetry/instrumentation-pg";

export function startTracing(): void {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  if (!endpoint) return;

  const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter({ url: `${endpoint.replace(/\/$/, "")}/v1/traces` }),
    instrumentations: [
      new HttpInstrumentation(),
      new ExpressInstrumentation(),
      new PgInstrumentation(),
    ],
  });
  sdk.start();
  console.log(`OpenTelemetry tracing exporting to ${endpoint}`);
}
