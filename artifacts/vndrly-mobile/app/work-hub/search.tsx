import React from "react";
import { Redirect } from "expo-router";

/** Existing bookmarks return to the workspace; search lives within Comms. */
export default function RetiredSearchPage() { return <Redirect href="/work-hub" />; }
