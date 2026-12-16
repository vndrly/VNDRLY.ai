import React, { useRef, useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { useColors } from "@/hooks/useColors";
import { catalogTitle } from "../../../../vndrly/src/lib/catalog-title";

function MeasuredTableCell({
  children,
  heading,
  onWidth,
}: {
  children: React.ReactNode;
  heading: boolean;
  onWidth: (width: number) => void;
}) {
  const ref = useRef<Text>(null);
  return (
    <Text
      ref={ref}
      onLayout={(event) => {
        const node = ref.current as unknown as {
          getBoundingClientRect?: () => { width: number };
        };
        onWidth(
          node?.getBoundingClientRect?.().width ??
            event.nativeEvent.layout.width,
        );
      }}
      style={{
        alignSelf: "flex-start",
        fontFamily: heading ? "Inter_700Bold" : "Inter_400Regular",
        fontWeight: heading ? "700" : "400",
        fontSize: 16,
        lineHeight: 20,
        padding: 1,
      }}
    >
      {children}
    </Text>
  );
}

function CourseTable({
  headers,
  rows,
  inline,
}: {
  headers: string[];
  rows: string[][];
  inline: (value: string) => React.ReactNode[];
}) {
  const [widths, setWidths] = useState<number[]>([]),
    columns = Math.max(headers.length, ...rows.map((row) => row.length));
  const measure = (column: number, width: number) =>
    setWidths((previous) => {
      if ((previous[column] ?? 0) >= width) return previous;
      const next = [...previous];
      next[column] = width;
      return next;
    });
  const ready = Array.from(
    { length: columns },
    (_, index) => widths[index] > 0,
  ).every(Boolean);
  return (
    <View style={{ minWidth: 0 }}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        style={{
          position: "absolute",
          left: -10000,
          width: 2000,
          alignItems: "flex-start",
        }}
      >
        {[headers, ...rows].map((row, i) =>
          row.map((cell, j) => (
            <MeasuredTableCell
              key={`${i}:${j}`}
              heading={i === 0}
              onWidth={(width) => measure(j, width)}
            >
              {inline(cell)}
            </MeasuredTableCell>
          )),
        )}
      </View>
      <ScrollView horizontal contentContainerStyle={{ padding: 2 }}>
        {ready ? (
          <View style={{ gap: 2 }}>
            {[headers, ...rows].map((row, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 2 }}>
                {row.map((cell, j) => (
                  <Text
                    key={j}
                    accessibilityRole={i === 0 ? "header" : undefined}
                    style={{
                      width: widths[j],
                      padding: 1,
                      color: "#ececec",
                      fontFamily:
                        i === 0 ? "Inter_700Bold" : "Inter_400Regular",
                      fontWeight: i === 0 ? "700" : "400",
                      fontSize: 16,
                      lineHeight: 20,
                      textAlign: i === 0 ? "center" : "left",
                    }}
                  >
                    {inline(cell)}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        ) : (
          <View style={{ height: 22 * (rows.length + 1) }} />
        )}
      </ScrollView>
    </View>
  );
}

export function cleanCourseContent(body: string, title: string) {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const first = lines.findIndex((line) => line.trim());
  if (
    first >= 0 &&
    catalogTitle(
      lines[first]
        .replace(/^\s*#{1,6}\s+/, "")
        .replace(/\s+#+\s*$/, "")
        .trim(),
    ) === catalogTitle(title).trim()
  )
    lines[first] = "";
  return lines
    .map((line) => {
      if (
        /^\s*(?:Complete\s+)?learner(?: and tester)? coursebook\s*(?:[·|]|$)/i.test(
          line,
        )
      )
        return "";
      if (/^\s*Revision:\s*\d{4}-\d{2}-\d{2}\./i.test(line))
        return line.replace(
          /^\s*Revision:\s*\d{4}-\d{2}-\d{2}\.\s*(?:Program:\s*[\w-]+\.\s*)?/i,
          "",
        );
      return line
        .replace(
          /\s+[—–-]\s+(?:learner and delivery guide|program and instructor guide|(?:complete\s+)?learner(?: and tester)? coursebook)(?=\s*$|[.,;])/gi,
          "",
        )
        .replace(/Integrated learner exercise:/gi, "Practical exercise:")
        .replace(/\s*[—–]\s*/g, ": ");
    })
    .join("\n")
    .trim();
}

/** Native rendering of the same authored blocks and inline syntax as CourseContent on web. */
export default function CourseContent({
  body,
  title,
}: {
  body: string;
  title: string;
}) {
  const colors = useColors(),
    text = {
      color: "#ececec",
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      lineHeight: 16,
    } as const;
  function inline(value: string): React.ReactNode[] {
    const pattern =
      /\[([^\]]+)\]\(([^\s)]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\*([^*\n]+)\*|_([^_\n]+)_|~~([^~]+)~~/g;
    const nodes: React.ReactNode[] = [];
    let end = 0;
    for (const match of value.matchAll(pattern)) {
      nodes.push(value.slice(end, match.index));
      const key = match.index;
      if (match[1])
        nodes.push(
          /^(https?:\/\/|mailto:|\/(?!\/))/.test(match[2]) ? (
            <Text
              key={key}
              accessibilityRole="link"
              style={{ color: colors.primary, textDecorationLine: "underline" }}
              onPress={() => {
                if (match[2].startsWith("/")) router.push(match[2] as never);
                else void Linking.openURL(match[2]);
              }}
            >
              {match[1]}
            </Text>
          ) : (
            <Text key={key}>{match[1]}</Text>
          ),
        );
      else if (match[3] || match[4])
        nodes.push(
          <Text
            key={key}
            style={{ fontFamily: "Inter_700Bold", fontWeight: "700" }}
          >
            {match[3] || match[4]}
          </Text>,
        );
      else if (match[5])
        nodes.push(
          <Text key={key} style={{ fontFamily: "monospace" }}>
            {match[5]}
          </Text>,
        );
      else if (match[8])
        nodes.push(
          <Text key={key} style={{ textDecorationLine: "line-through" }}>
            {match[8]}
          </Text>,
        );
      else
        nodes.push(
          <Text key={key} style={{ fontStyle: "italic" }}>
            {match[6] || match[7]}
          </Text>,
        );
      end = match.index! + match[0].length;
    }
    nodes.push(value.slice(end));
    return nodes;
  }
  const lines = cleanCourseContent(body, title).split("\n"),
    blocks: React.ReactNode[] = [];
  let previousMargin = 0;
  const append = (node: React.ReactNode, top = 0, bottom = 0) => {
    blocks.push(<View key={blocks.length} style={{marginTop: Math.max(previousMargin, top)}}>{node}</View>);
    previousMargin = bottom;
  };
  const cells = (line: string) =>
    line
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((cell) => cell.trim());
  for (let i = 0; i < lines.length; ) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }
    const key = i;
    if (/^```|^~~~/.test(line)) {
      const fence = line.slice(0, 3),
        code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence))
        code.push(lines[i++]);
      i++;
      append(
        <ScrollView key={key} horizontal>
          <Text selectable style={[text, { fontFamily: "monospace", lineHeight: 15 }]}>
            {code.join("\n")}
          </Text>
        </ScrollView>, 13, 13,
      );
      continue;
    }
    if (/^#{1,6}\s/.test(line)) {
      append(
        <Text
          key={key}
          accessibilityRole="header"
          style={[
            text,
            {
              fontFamily: "Inter_700Bold",
              fontSize: 14,
              lineHeight: 19.6,
              fontWeight: "700",
            },
          ]}
        >
          {inline(line.replace(/^#{1,6}\s+/, "").replace(/\s+#+$/, ""))}
        </Text>, 0, 8,
      );
      i++;
      continue;
    }
    if (/^([-*_])(?:\s*\1){2,}$/.test(line)) {
      append(
        <View
          key={key}
          style={{ borderBottomWidth: 1, borderBottomColor: "#ffffff33" }}
        />,
      );
      i++;
      continue;
    }
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\|?\s*:?-{3,}/.test(lines[i + 1].trim())
    ) {
      const headers = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|"))
        rows.push(cells(lines[i++]));
      append(
        <CourseTable key={key} headers={headers} rows={rows} inline={inline} />,
      );
      continue;
    }
    if (/^(?:[-*+]\s|\d+[.)]\s)/.test(line)) {
      const ordered = /^\d/.test(line),
        items: React.ReactNode[] = [],
        start = ordered ? parseInt(line, 10) : 0,
        re = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/;
      while (i < lines.length && re.test(lines[i])) {
        const number = start + items.length;
        items.push(
          <View key={i} style={{ flexDirection: "row", gap: 8 }}>
            <Text style={[text,{fontSize:16,lineHeight:20}]}>{ordered ? `${number}.` : "•"}</Text>
            <Text style={[text, { flex: 1, fontSize:16, lineHeight:20 }]}>
              {inline(lines[i++].replace(re, "").replace(/^\[[ xX]\]\s*/, ""))}
            </Text>
          </View>,
        );
      }
      append(
        <View key={key} style={{ paddingLeft: 24 }}>
          {items}
        </View>, 16, 16,
      );
      continue;
    }
    if (/^>\s?/.test(line)) {
      append(
        <View key={key} style={{ marginHorizontal: 40 }}>
          <Text style={[text,{fontSize:16,lineHeight:20}]}>{inline(line.replace(/^>\s?/, ""))}</Text>
        </View>, 16, 16,
      );
      i++;
      continue;
    }
    const paragraph = [lines[i++]];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>|```|~~~)/.test(lines[i].trim()) &&
      !lines[i].includes("|")
    )
      paragraph.push(lines[i++]);
    append(
      <Text key={key} selectable style={text}>
        {inline(paragraph.join(" "))}
      </Text>,
    );
  }
  return <View style={{ minWidth: 0 }}>{blocks}{previousMargin>0?<View style={{height:previousMargin}}/>:null}</View>;
}
