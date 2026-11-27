type Level = "debug" | "info" | "warn" | "error";

const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const configured = (process.env.LOG_LEVEL ?? "info").toLowerCase() as Level;
const threshold = LEVELS[configured] ?? LEVELS.info;
const json = process.env.NODE_ENV === "production";

type Fields = Record<string, unknown>;

function write(level: Level, message: string, fields: Fields = {}): void {
  if (LEVELS[level] < threshold) return;

  const time = new Date().toISOString();
  const stream = level === "error" || level === "warn" ? process.stderr : process.stdout;

  if (json) {
    stream.write(JSON.stringify({ time, level, message, ...fields }) + "\n");
    return;
  }

  const extras = Object.entries(fields)
    .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(" ");
  stream.write(`${time} ${level.toUpperCase().padEnd(5)} ${message}${extras ? " " + extras : ""}\n`);
}

export const logger = {
  debug: (message: string, fields?: Fields) => write("debug", message, fields),
  info: (message: string, fields?: Fields) => write("info", message, fields),
  warn: (message: string, fields?: Fields) => write("warn", message, fields),
  error: (message: string, fields?: Fields) => write("error", message, fields)
};

export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "***";
  return `${user.slice(0, 2)}***@${domain}`;
}

export function errorFields(error: unknown): Fields {
  if (error instanceof Error) {
    const e = error as Error & { type?: string; code?: string; statusCode?: number; requestId?: string };
    return {
      error: e.message,
      errorType: e.type ?? e.name,
      ...(e.code && { errorCode: e.code }),
      ...(e.statusCode && { stripeStatus: e.statusCode }),
      ...(e.requestId && { stripeRequestId: e.requestId }),
      ...(threshold <= LEVELS.debug && { stack: e.stack })
    };
  }
  return { error: String(error) };
}
