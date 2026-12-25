"use client";

import type { AgentStep, BuildResult, ProjectStatus } from "@/lib/server/agent";
import type { Pilot } from "./pilot";
import type { Plan } from "./plan";

export type { AgentStep, BuildResult, ProjectStatus };
export type Project = {
  id: string;
  title: string;
  request: string;
  status: ProjectStatus;
  plan: Plan | null;
  result: BuildResult | null;
  pilot: Pilot | null;
  pilotOld: boolean;
  steps: AgentStep[];
  studyId: string | null;
  pending: string | null;
  ownKey: boolean;
  calls: number;
  createdAt: string;
  updatedAt: string;
};
export type ProjectSummary = Pick<Project, "id" | "title" | "status" | "studyId" | "createdAt" | "updatedAt">;

/** The researcher's own Anthropic key, shared with the research assistant (kept in this browser only). */
const KEY_STORE = "asdaa-anthropic-key";
export const ownKey = () => {
  try {
    return localStorage.getItem(KEY_STORE) ?? "";
  } catch {
    return "";
  }
};

export class AgentError extends Error {}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const key = ownKey();
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(key ? { "x-anthropic-key": key } : {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AgentError(body.error ?? "failed");
  return body as T;
}

const one = (id: string) => `/api/agent/${encodeURIComponent(id)}`;
const act = (id: string, body: Record<string, unknown>) => call<{ project: Project }>(one(id), { method: "POST", body: JSON.stringify(body) }).then((r) => r.project);

export const agentApi = {
  list: () => call<{ projects: ProjectSummary[]; left: number; perDay: number; ready: boolean }>("/api/agent"),
  create: (request: string) => call<{ project: Project }>("/api/agent", { method: "POST", body: JSON.stringify({ request }) }).then((r) => r.project),
  get: (id: string) => call<{ project: Project }>(one(id)).then((r) => r.project),
  editPlan: (id: string, plan: Plan) => call<{ project: Project }>(one(id), { method: "PUT", body: JSON.stringify({ plan }) }).then((r) => r.project),
  remove: (id: string) => call(one(id), { method: "DELETE" }),
  advance: (id: string) => act(id, { action: "advance" }),
  change: (id: string, text: string) => act(id, { action: "change", text }),
  approvePlan: (id: string, locale: string) => act(id, { action: "approvePlan", locale }),
  accept: (id: string) => act(id, { action: "accept" }),
  pilot: (id: string) => act(id, { action: "pilot" }),
  stopPilot: (id: string) => act(id, { action: "stopPilot" }),
  fixes: (id: string, ids: string[], locale: string) => act(id, { action: "fixes", ids, locale }),
};

/** Whether the agent has work to do (the page keeps asking it to go on). */
export const working = (s: ProjectStatus) => s === "drafting" || s === "building" || s === "piloting";
