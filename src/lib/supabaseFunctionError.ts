type ParsedFunctionError = {
  status?: number;
  code?: string;
  message: string;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function parseFunctionInvokeError(error: unknown): Promise<ParsedFunctionError> {
  const fallback: ParsedFunctionError = {
    message: error instanceof Error ? error.message : "Request failed",
  };

  if (!isObject(error)) {
    return fallback;
  }

  const context = error["context"];
  if (!context || typeof context !== "object" || context === null) {
    return fallback;
  }

  const response = context as Response;
  const status = typeof response.status === "number" ? response.status : undefined;

  try {
    const body = await response.clone().json() as {
      error?: string;
      message?: string;
      code?: string;
    };
    return {
      status,
      code: body?.code,
      message: body?.error || body?.message || fallback.message,
    };
  } catch {
    return { ...fallback, status };
  }
}

