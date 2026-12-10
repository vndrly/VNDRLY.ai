import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAdmin } from "../../shared/context";
import { useRemote } from "../../shared/data";
import { Card, Icon, Notice } from "../../shared/ui";

type Metrics = {
  safetyScore?: number;
  daysWithoutRecordable?: number | null;
  openEventCount?: number;
  openHipoCount?: number;
};
type Maturity = { score?: number; incomplete?: boolean };
type Recommendation = { id: string; title: string; reason: string; href: string; deltaPoints: number | null; basis: string };
type Rubric = { active?: boolean; score?: { earnedPoints?: number }; recommendations?: Recommendation[] };

function bodyData<T>(value: unknown): T | null {
  if (!value || typeof value !== "object" || !("data" in value)) return null;
  return (value as { data: T }).data ?? null;
}

export default function SafetyProgramCard() {
  const { api, appearance, contextKey, navigate, brand } = useAdmin();
  const metrics = useRemote<unknown>(`safety-metrics:${contextKey}`, () => api.get("/api/safety/metrics"));
  const maturity = useRemote<unknown>(`safety-maturity:${contextKey}`, () => api.get("/api/safety/maturity"));
  const rubric = useRemote<unknown>(`safety-rubric:${contextKey}`, () => api.get("/api/safety/rubric"));
  useEffect(() => {
    const timer = setInterval(() => {
      void metrics.reload();
      void maturity.reload();
      void rubric.reload();
    }, 60000);
    return () => clearInterval(timer);
  }, [metrics.reload, maturity.reload, rubric.reload]);
  const stats = bodyData<Metrics>(metrics.data);
  const program = bodyData<Maturity>(maturity.data);
  const scorecard = bodyData<Rubric>(rubric.data);
  const score = scorecard?.active && scorecard.score?.earnedPoints != null
    ? scorecard.score.earnedPoints.toFixed(1)
    : program?.score != null
      ? String(program.score)
      : "—";
  const recommendations = scorecard?.recommendations ?? [];
  return (
    <Card
      title="Safety program"
      icon="shield-alert"
      testID="safety-dashboard-card"
      style={styles.card}
      actions={
        <Pressable accessibilityRole="link" onPress={() => navigate("/work-hub/library")} style={styles.library}>
          <Icon name="book-open" size={16} color={brand.primary} />
          <Text style={[styles.libraryText, { textDecorationColor: brand.primary }]}>Library</Text>
        </Pressable>
      }
    >
      {metrics.error && !stats ? <Notice>Safety program figures are unavailable.</Notice> : null}
      <View style={[styles.tile, { borderColor: brand.primary }, appearance === "web" && styles.webTile]} testID="safety-dashboard-open-notifications">
        <View style={styles.grid}>
          <Pressable accessibilityRole="button" onPress={() => navigate("/work-hub/library?tab=certifications")} style={styles.cell}>
            <Text style={styles.label}>VNDRLY Safety Program</Text>
            <Text style={styles.value}>{score}</Text>
            {program?.incomplete ? <Text style={styles.label}>Assessment Incomplete</Text> : null}
          </Pressable>
          <View style={styles.cell}>
            <Text style={styles.label}>Days without recordable</Text>
            <Text style={styles.value}>{stats?.daysWithoutRecordable ?? "—"}</Text>
          </View>
          <View style={styles.cell}>
            <Text style={styles.label}>Open events</Text>
            <Text style={styles.value}>{stats?.openEventCount ?? "—"}</Text>
          </View>
          <View style={styles.cell}>
            <Text style={styles.label}>Open HiPo</Text>
            <Text style={styles.value}>{stats?.openHipoCount ?? "—"}</Text>
          </View>
        </View>
      </View>
      <View style={styles.improvements}>
        <View style={styles.improvementHeading}>
          <Text style={styles.improvementTitle}>Improve your safety score</Text>
          <Pressable accessibilityRole="link" onPress={() => navigate("/safety-rubric")}>
            <Text style={[styles.rubricLink, { color: brand.primary }]}>Safety Rubric</Text>
          </Pressable>
        </View>
        {recommendations.map((action) => (
          <Pressable key={action.id} accessibilityRole="link" onPress={() => navigate(action.href)} style={styles.recommendation}>
            <Text style={styles.recommendationTitle}>{action.title}</Text>
            <Text style={styles.reason}>{action.reason}</Text>
            {action.basis === "rubric" && action.deltaPoints != null ? (
              <Text style={styles.reason}>{`Potential rubric credit after review: +${action.deltaPoints.toFixed(2)}`}</Text>
            ) : null}
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 0 },
  library: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 6 },
  libraryText: { color: "#ffffff", fontSize: 13, lineHeight: 18, textDecorationLine: "underline" },
  tile: { padding: 12, borderWidth: 2, borderRadius: 12, backgroundColor: "rgba(39,70,95,0.5)" },
  webTile: { backgroundColor: "#303034" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  cell: { width: "47%", minWidth: 120, gap: 0 },
  label: { color: "#b3b3b3", fontSize: 12, lineHeight: 18 },
  value: { color: "#ececec", fontSize: 22, lineHeight: 28, fontWeight: "700" },
  improvements: { marginTop: 12, gap: 8 },
  improvementHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  improvementTitle: { color: "#ececec", fontSize: 13, lineHeight: 20, fontWeight: "700" },
  rubricLink: { fontSize: 13, lineHeight: 20 },
  recommendation: { gap: 4 },
  recommendationTitle: { color: "#ececec", fontSize: 13, lineHeight: 20 },
  reason: { color: "#b3b3b3", fontSize: 12, lineHeight: 18 },
});
