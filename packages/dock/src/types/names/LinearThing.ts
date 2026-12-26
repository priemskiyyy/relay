/**
 * The things of which Linear tells what happened to them, from `@linear/sdk` 104.3.0. Written by `scripts/write-names.mjs`.
 *
 * @example
 * ```ts
 * const type: LinearThing = "Issue";
 * ```
 */
export type LinearThing =
  | "AgentSessionEvent"
  | "AppUserNotification"
  | "Attachment"
  | "AuditEntry"
  | "Comment"
  | "Customer"
  | "CustomerNeed"
  | "Cycle"
  | "Document"
  | "Initiative"
  | "InitiativeUpdate"
  | "Issue"
  | "IssueLabel"
  | "IssueSLA"
  | "OAuthApp"
  | "PermissionChange"
  | "Project"
  | "ProjectUpdate"
  | "Reaction"
  | "User";
