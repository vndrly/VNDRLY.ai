import React from "react";
import { Redirect, useLocalSearchParams } from "expo-router";
import NativeWorkHubModule from "@/components/work-hub/NativeWorkHubModule";
import GateWebPage from "@/components/GateWebPage";

export default function WorkHubModuleScreen() {
  const { module } = useLocalSearchParams<{ module?: string | string[] }>();
  const name = Array.isArray(module) ? module[0] : module;
  return <WorkHubModuleWorkspace module={name} />;
}

export function WorkHubModuleWorkspace({ module }: { module?: string }) {
  const companion = module === "tasks-forms" ? "managed-crews" : module === "files-notes" ? "files" : module;
  if (companion === "files") return <Redirect href={"/work-hub?view=files" as never} />;
  if (companion === "askv") return <Redirect href="/work-hub" />;
  if (companion === "managed-crews") return <Redirect href={"/admin/tasks-crews" as never} />;
  if (["managed-crews", "files", "assets"].includes(companion ?? "")) return <NativeWorkHubModule module={companion as "managed-crews" | "files" | "assets"} />;
  return <GateWebPage path={companion ? `/work-hub/${encodeURIComponent(companion)}` : "/work-hub"} />;
}
