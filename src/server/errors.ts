import type { Permission } from "@/lib/permissions";

export class AppError extends Error {
  constructor(message: string, public status = 400, public code?: string, public permission?: Permission) {
    super(message);
  }
}
export const notFound = (what: string) => new AppError(`${what} was not found.`, 404);
export const forbidden = (message = "You do not have permission to do this.") => new AppError(message, 403, "FORBIDDEN");
export const conflict = (message: string) => new AppError(message, 409, "CONFLICT");
export const noDatabase = () =>
  new AppError("No database is connected yet. Set DATABASE_URL, then run the migrations and seed.", 503, "NO_DATABASE");
