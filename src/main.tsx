import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "./style.css";
import { Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Report } from "./pages/Report";
import { note, watch } from "./problems";
import { t } from "./i18n";

watch();

/** Without this, one faulty screen would leave an empty window. */
class Safe extends Component<{ children: ReactNode }, { error?: Error; reporting?: boolean }> {
  state: { error?: Error; reporting?: boolean } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    note(error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="fatal">
        <h1>{t("This screen failed")}</h1>
        <p>{t("Your mods are not affected.")} {String(this.state.error)}</p>
        <button type="button" className="btn main" onClick={() => location.reload()}>
          {t("Reload Palm")}
        </button>
        <button type="button" className="btn plain" onClick={() => this.setState({ reporting: true })}>
          {t("Report this problem")}
        </button>
        {this.state.reporting && <Report start={{ category: "ui", error: String(this.state.error) }} repo="" version="" onClose={() => this.setState({ reporting: false })} />}
      </div>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <Safe>
    <App />
  </Safe>,
);
