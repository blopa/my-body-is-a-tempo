// The small toolkit the content parsers use to check their JSON: problems are collected, never thrown, so one build
// lists every mistake at once, and every message has the same shape:
//
//   <file>: <where>: <what is wrong>

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Where problems are written down, with the file they belong to. */
export class Report {
  readonly errors: string[] = [];
  constructor(readonly file: string) {}

  error(where: string, message: string) {
    this.errors.push(`${this.file}: ${where}: ${message}`);
  }

  /** True when nothing went wrong since `mark` (the error count taken earlier). */
  cleanSince(mark: number) {
    return this.errors.length === mark;
  }
}
