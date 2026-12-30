import list from "../../tools/problems.json";

export interface Problem {
  service: string;
  cause: string;
  fix: string;
  urgent: boolean;
  perAccount?: boolean;
}

/** Every known cause and its fix, shared with the Python side. */
export const PROBLEMS: Record<string, Problem | undefined> = list;

export const SERVICES = [...new Set(Object.values(list).map((p) => p.service))];
