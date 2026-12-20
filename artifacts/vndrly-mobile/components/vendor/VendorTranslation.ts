import {useTranslation} from "react-i18next";
import i18n from "@/lib/i18n";
import en from "../../../vndrly/src/lib/locales/en.json";
import es from "../../../vndrly/src/lib/locales/es.json";

// Use the web page's exact copy without replacing any existing mobile copy.
const namespace="vendor-web-parity";
i18n.addResourceBundle("en",namespace,en,true,false);
i18n.addResourceBundle("es",namespace,es,true,false);
export function useVendorTranslation(){return useTranslation(namespace);}
