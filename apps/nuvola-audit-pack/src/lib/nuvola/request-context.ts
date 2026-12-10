import {
  resolveNuvolaRequestContext,
  type ResolvedNuvolaContext,
} from "./runtime.ts";

export type ResolvedRequestContext = ResolvedNuvolaContext;

export function resolveRequestContext(request: Request): ResolvedNuvolaContext {
  return resolveNuvolaRequestContext(request);
}
