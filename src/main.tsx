import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import CountPage from "./Count";
import NightSummaryPage from "./NightSummary";
import { decodeNight, nightFromHash } from "./lib/nightly";

/** The main page, the nightly steak count (#/count), or the shareable daily steak summary (#/night/<data>). */
function Root() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHash = () => {
      setHash(window.location.hash);
      if (window.location.hash.startsWith("#/")) window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const encoded = nightFromHash(hash);
  const snapshot = useMemo(() => (encoded === null ? null : decodeNight(encoded)), [encoded]);
  if (encoded !== null) return <NightSummaryPage key={encoded} snapshot={snapshot} backHref={import.meta.env.BASE_URL} />;
  if (hash === "#/count") return <CountPage />;
  return <App />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
