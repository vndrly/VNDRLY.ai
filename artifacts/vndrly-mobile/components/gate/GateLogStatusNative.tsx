export type GateLogStatus = { loading: boolean; messages: { text: string; tone: "error" | "muted" }[] };
export default function GateLogStatusNative(_props: { status: GateLogStatus }) { return null; }
