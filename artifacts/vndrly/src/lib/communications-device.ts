/** The native container identifies iOS; never infer phone layout from desktop width. */
export function isIPhoneCommunications() {
 if (typeof window === "undefined") return false;
 const params = new URLSearchParams(window.location.search);
 return params.get("gateDevice") === "ios" && (params.get("gateFormFactor") === "phone" || /iPhone|iPod/i.test(window.navigator.userAgent));
}
