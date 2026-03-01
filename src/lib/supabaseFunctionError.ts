type ParsedFunctionError = {
  status?: number;
  code?: string;
  stage?: string;
  message: string;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function parseFunctionInvokeError(error: unknown): Promise<ParsedFunctionError> {
  const fallbackMessage =
    error instanceof Error && error.message.toLowerCase().includes("non-2xx")
      ? "Request failed"
      : error instanceof Error
        ? error.message
        : "Request failed";

  const fallback: ParsedFunctionError = {
    message: fallbackMessage,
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
      stage?: string;
    };
    return {
      status,
      code: body?.code,
      stage: body?.stage,
      message: body?.error || body?.message || fallback.message,
    };
  } catch {
    try {
      const rawText = (await response.clone().text()).trim();
      const message =
        rawText && !rawText.toLowerCase().includes("non-2xx")
          ? rawText
          : fallback.message;

      return { ...fallback, status, message };
    } catch {
      return { ...fallback, status };
    }
  }
}

