import React, { useEffect, useState } from "react";
import { View, Text, TextInput } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { apiFetchRaw } from "@/lib/api";
import { useBrand } from "@/hooks/use-brand";
import { BrandedSelect, NativeOption } from "./analytics-native-ui";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
type Company = {
  companyName: string;
  ein: string;
  bankName: string;
  routingNumber: string;
  accountLast4: string;
  accountType: "checking" | "savings";
  status: string;
  lastTestAt: string | null;
};
const empty: Company = {
  companyName: "",
  ein: "",
  bankName: "",
  routingNumber: "",
  accountLast4: "",
  accountType: "checking",
  status: "",
  lastTestAt: null,
};
async function request(path: string, method = "GET", body?: unknown) {
  const response = await apiFetchRaw(`/api${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Error(data.error ?? "Direct deposit could not be saved");
  return data;
}
export default function ProfileDirectDeposit({
  vendorId,
}: {
  vendorId: number;
}) {
  const brand = useBrand(),
    [company, setCompany] = useState<Company>(empty),
    [accountNumber, setAccountNumber] = useState(""),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setAccountNumber("");
    setMessage("");
    setError("");
    setCompany(empty);
    void request(`/payroll/vendors/${vendorId}/direct-deposit`)
      .then((data) => {
        if (live) setCompany({ ...empty, ...data });
      })
      .catch((cause) => {
        if (live) setError(cause.message);
      });
    return () => {
      live = false;
    };
  }, [vendorId]);
  async function save() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = (await request(
        `/payroll/vendors/${vendorId}/direct-deposit`,
        "PUT",
        {
          companyName: company.companyName,
          ein: company.ein,
          bankName: company.bankName,
          routingNumber: company.routingNumber,
          accountNumber,
          accountType: company.accountType,
        },
      )) as Company;
      setCompany({ ...empty, ...saved });
      setAccountNumber("");
      setMessage(
        saved.accountLast4
          ? `Company account ending ${saved.accountLast4} is saved.`
          : "Company setup saved.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Direct deposit could not be saved",
      );
    } finally {
      setBusy(false);
    }
  }
  async function testFile() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = (await request(
        `/payroll/vendors/${vendorId}/direct-deposit/test`,
        "POST",
        {},
      )) as {
        file: string;
        fileName: string;
        employeeCount: number;
        message: string;
      };
      const uri =
        FileSystem.cacheDirectory + result.fileName.replace(/[\/]/g, "_");
      await FileSystem.writeAsStringAsync(uri, result.file);
      await Sharing.shareAsync(uri, {
        mimeType: "text/plain",
        dialogTitle: result.fileName,
      });
      setCompany((current) => ({
        ...current,
        status: "tested",
        lastTestAt: new Date().toISOString(),
      }));
      setMessage(
        `${result.message} ${result.employeeCount} employee account${result.employeeCount === 1 ? "" : "s"} included.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The test file could not be created",
      );
    } finally {
      setBusy(false);
    }
  }
  const text = {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    color: "#ececec",
  } as const;
  return (
    <View style={{ gap: 12 }}>
      <Text style={text}>
        This is the company bank account that funds payroll. The test file is a
        zero-amount prenote for this account and for every employee who has
        direct deposit saved. Give that file to the bank. VNDRLY does not submit
        it or move money.
      </Text>
      {(
        [
          ["companyName", "Company name on the bank file", 16],
          ["ein", "EIN", 11],
          ["bankName", "Bank name", 23],
          ["accountType", "Account type", 0],
          ["routingNumber", "Bank routing number", 9],
          ["accountNumber", "Funding account number", 17],
        ] as const
      ).map(([key, label, max]) => (
        <View key={key} style={{ gap: 6 }}>
          <Text style={text}>{label}</Text>
          {key === "accountType" ? (
            <BrandedSelect
              accessibilityLabel="Account type"
              value={company.accountType}
              onChange={(event) =>
                setCompany({
                  ...company,
                  accountType: event.target.value as Company["accountType"],
                })
              }
            >
              <NativeOption value="checking">Checking</NativeOption>
              <NativeOption value="savings">Savings</NativeOption>
            </BrandedSelect>
          ) : (
            <TextInput
              accessibilityLabel={label}
              maxLength={max}
              autoComplete="off"
              keyboardType={
                ["ein", "routingNumber", "accountNumber"].includes(key)
                  ? "numeric"
                  : "default"
              }
              placeholder={
                key === "accountNumber" && company.accountLast4
                  ? `Saved account ending ${company.accountLast4}`
                  : ""
              }
              placeholderTextColor="#b8bec6"
              value={key === "accountNumber" ? accountNumber : company[key]}
              onChangeText={(value) => {
                if (key === "accountNumber")
                  setAccountNumber(value.replace(/\D/g, "").slice(0, 17));
                else
                  setCompany({
                    ...company,
                    [key]:
                      key === "routingNumber"
                        ? value.replace(/\D/g, "").slice(0, 9)
                        : value,
                  });
              }}
              style={[
                text,
                {
                  height: 36,
                  borderWidth: 2,
                  borderColor: brand.primary,
                  borderRadius: 999,
                  paddingHorizontal: 12,
                },
              ]}
            />
          )}
        </View>
      ))}
      {company.lastTestAt && (
        <Text style={text}>
          Last test file created {new Date(company.lastTestAt).toLocaleString()}
          .
        </Text>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={text}>
          {error}
        </Text>
      )}
      {!!message && <Text style={text}>{message}</Text>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <ProfileMiniCardButton
          inHeader
          borderColor={brand.primary}
          disabled={busy}
          onPress={() => void save()}
        >
          {busy ? "Saving…" : "Save company setup"}
        </ProfileMiniCardButton>
        <ProfileMiniCardButton
          inHeader
          borderColor={brand.primary}
          disabled={busy}
          onPress={() => void testFile()}
        >
          Create test file
        </ProfileMiniCardButton>
      </View>
    </View>
  );
}
