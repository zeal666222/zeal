import { z } from "zod";
import { AppError, ErrorCode } from "@/lib/errors";

export const postIdSchema = z.guid();

export function visiblePost<T extends {
  or: (filters: string) => T;
  eq: (column: string, value: boolean) => T;
  is: (column: string, value: null) => T;
}>(query: T): T {
  return query.or("isFlagged.is.null,isFlagged.eq.false").eq("isArchived", false).is("deletedAt", null);
}

export function throwEngagementError(error: string | undefined, action: string): never {
  switch (error) {
    case "not_authenticated":
      throw new AppError("Please sign in", 401, ErrorCode.AUTH_UNAUTHORIZED);
    case "post_not_found":
      throw new AppError("Post not found", 404, ErrorCode.NOT_FOUND);
    case "invalid_content":
      throw new AppError("Comment must contain 1 to 1000 characters", 400, ErrorCode.VALIDATION_INPUT);
    case "invalid_parent":
      throw new AppError("Parent comment must belong to the same post", 400, ErrorCode.VALIDATION_INPUT);
    case "comment_conflict":
      throw new AppError("This comment submission conflicts with an existing one", 409, ErrorCode.VALIDATION_INPUT);
    default:
      throw new AppError(action, 500, ErrorCode.INTERNAL_SERVER);
  }
}
