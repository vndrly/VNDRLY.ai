import { Platform } from "react-native";
/** Export uses the platform share sheet on iOS and a download on the preview. */
export async function shareTicketCsv(name: string, csv: string) {
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const { File, Paths } = await import("expo-file-system"),
    sharing = await import("expo-sharing");
  const file = new File(Paths.cache, name);
  try {
    file.create({ overwrite: true });
    file.write(csv);
    await sharing.shareAsync(file.uri, {
      mimeType: "text/csv",
      UTI: "public.comma-separated-values-text",
    });
  } finally {
    if (file.exists) file.delete();
  }
}
