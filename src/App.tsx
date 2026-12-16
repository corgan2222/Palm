import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Check, Compass, Download, House, Layers, Minus, Settings as Gear, Square, TriangleAlert, X } from "lucide-react";
import { api, type Boot, type Catalogue, type Installed, type Item, type Updates } from "./api";
import { useInstaller } from "./install";
import { play, setSounds } from "./sound";
import { Ctx, type Page, type Store } from "./ui";
import logo from "./logo.svg";
import { Home } from "./pages/Home";
import { Discover } from "./pages/Discover";
import { Details } from "./pages/Details";
import { InstalledPage } from "./pages/Installed";
import { Downloads } from "./pages/Downloads";
import { SettingsPage } from "./pages/Settings";
import { Setup } from "./pages/Setup";
import { AskDialog } from "./pages/Ask";

const NAV: [Page, string, typeof House][] = [
  ["home", "Home", House],
  ["discover", "Discover", Compass],
  ["installed", "Installed", Layers],
  ["downloads", "Downloads", Download],
  ["settings", "Settings", Gear],
];

function Titlebar() {
  const w = getCurrentWindow();
  return (
    <div className="titlebar" data-tauri-drag-region>
      <span data-tauri-drag-region>Palm</span>
      <button type="button" aria-label="Minimise" onClick={() => void w.minimize()}>
        <Minus size={15} />
      </button>
      <button type="button" aria-label="Maximise or restore" onClick={() => void w.toggleMaximize()}>
        <Square size={12} />
      </button>
      <button type="button" className="close" aria-label="Close" onClick={() => void w.close()}>
        <X size={16} />
      </button>
    </div>
  );
}

export function App() {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [fatal, setFatal] = useState("");
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [loading, setLoading] = useState(false);
  const [installed, setInstalled] = useState<Installed[]>([]);
  const [updates, setUpdates] = useState<Updates | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [page, setPage] = useState<Page>("home");
  const [mod, setMod] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [toasts, setToasts] = useState<{ id: number; text: string; bad?: boolean; leaving?: boolean }[]>([]);
  const [palmUpdate, setPalmUpdate] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const main = useRef<HTMLElement>(null);

  const dismiss = (id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 220);
  };
  const toast = useCallback((text: string, bad?: boolean) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, bad }]);
    setTimeout(() => dismiss(id), bad ? 9000 : 4000);
  }, []);

  const attempt = useCallback<Store["attempt"]>(
    async (f, done) => {
      try {
        await f();
        if (done) toast(done);
        return true;
      } catch (e) {
        toast(String(e), true);
        return false;
      }
    },
    [toast],
  );

  const reload = useCallback(async () => {
    await attempt(async () => {
      const [b, i] = await Promise.all([api.boot(), api.installed()]);
      setBoot(b);
      setInstalled(i);
      setTick((t) => t + 1);
    });
  }, [attempt]);

  const refreshCatalogue = useCallback(
    async (fresh: boolean) => {
      setLoading(true);
      await attempt(async () => setCatalogue(await api.catalogue(fresh)));
      setLoading(false);
      // New and changed listings are checked in the background; they appear once they pass.
      void api.verifyListings().then(async (changed) => changed && setCatalogue(await api.catalogue(false)), () => {});
      // Installed mods show current test results, which just changed.
      await attempt(async () => setInstalled(await api.installed()));
    },
    [attempt],
  );

  const installedNow = useCallback(
    async (name: string) => {
      toast(`${name} is installed`);
      await reload();
    },
    [toast, reload],
  );
  const fail = useCallback((text: string) => toast(text, true), [toast]);
  const { jobs, ask, install, onDownloads } = useInstaller(installedNow, fail);

  // A soft click for the buttons that matter, wherever they are.
  useEffect(() => {
    const on = (e: MouseEvent) => (e.target as Element).closest?.(".btn.main:enabled, button.get, .switch:enabled") && play("click");
    document.addEventListener("click", on);
    return () => document.removeEventListener("click", on);
  }, []);

  useEffect(() => {
    api
      .boot()
      .then(async (b) => {
        // Before the first screen, so it never claims that nothing is installed.
        await api.installed().then(setInstalled, () => {});
        setBoot(b);
        if (NAV.some(([id]) => id === b.settings.startPage)) setPage(b.settings.startPage as Page);
        void refreshCatalogue(false).then(() => {
          if (b.settings.refreshOnStart && b.settings.onboarded) void api.checkUpdates().then(setUpdates, () => {});
        });
      })
      .catch((e) => setFatal(String(e)));
    void api.downloads().then(setItems);
    const off = listen<Item[]>("downloads", (e) => {
      setItems(e.payload);
      onDownloads(e.payload);
    });
    return () => void off.then((f) => f());
  }, [refreshCatalogue, onDownloads]);

  const updatePalm = useCallback(async () => {
    setUpdating(true);
    // On success the installer closes Palm, so coming back here means it did not work.
    await attempt(() => api.installAppUpdate());
    setUpdating(false);
  }, [attempt]);
  // At start a new version installs right away. One found later waits for a click.
  const auto = boot?.settings.autoUpdate;
  useEffect(() => {
    if (!auto) return;
    const check = (first: boolean) =>
      api.appUpdate().then(
        (v) => {
          setPalmUpdate(v);
          if (v && first) void updatePalm();
        },
        () => {}, // offline, or a copy that was not installed
      );
    void check(performance.now() < 20_000);
    const t = setInterval(() => void check(false), 4 * 3600_000);
    return () => clearInterval(t);
  }, [auto, updatePalm]);

  // Vodka may have been started, or mods changed, while another window was in front.
  useEffect(() => {
    const back = () => void reload();
    window.addEventListener("focus", back);
    return () => window.removeEventListener("focus", back);
  }, [reload]);

  useEffect(() => {
    if (!boot) return;
    document.documentElement.dataset.accent = boot.settings.accent;
    setSounds(boot.settings.sounds);
    document.documentElement.dataset.still = String(boot.settings.reduceMotion);
  }, [boot]);

  useEffect(() => void main.current?.scrollTo(0, 0), [page, mod]);

  const store = useMemo<Store | null>(
    () =>
      boot && {
        boot, setBoot, setPalmUpdate, catalogue, loading, refreshCatalogue, installed, updates, reload, tick, items, page, jobs, toast, attempt,
        install: (t) => void install(t),
        checkUpdates: async () => {
          await attempt(async () => {
            const u = await api.checkUpdates();
            setUpdates(u);
            const n = Object.keys(u.updates).length;
            toast(u.errors.length ? `Could not check: ${u.errors.join("; ")}` : n ? `${n} ${n === 1 ? "update" : "updates"} available` : "No updates found", u.errors.length > 0);
          });
        },
        go: (p) => {
          setMod(null);
          setPage(p);
        },
        openMod: setMod,
      },
    [boot, catalogue, loading, refreshCatalogue, installed, updates, reload, tick, items, page, jobs, install, toast, attempt],
  );

  if (fatal) return <div className="fatal">Palm could not start: {fatal}</div>;
  if (!store || !boot) return <Titlebar />;

  const active = items.filter((i) => i.state === "active" || i.state === "queued").length;
  const count: Partial<Record<Page, number>> = { downloads: active, installed: Object.keys(updates?.updates ?? {}).length };

  return (
    <Ctx.Provider value={store}>
      <Titlebar />
      {!boot.settings.onboarded ? (
        <Setup />
      ) : (
        <div className="shell">
          <nav aria-label="Main">
            <div className="brand">
              <img src={logo} alt="" width={34} height={34} />
              <b>Palm</b>
            </div>
            {NAV.map(([id, name, Icon]) => (
              <button key={id} type="button" aria-current={page === id ? "page" : undefined} onClick={() => {
                  if (page !== id || mod) play("nav");
                  store.go(id);
                }}>
                <Icon size={19} />
                <span>{name}</span>
                {!!count[id] && <i aria-label={`${count[id]} waiting`}>{count[id]}</i>}
              </button>
            ))}
            {palmUpdate && !updating && (
              <button type="button" className="fresh" onClick={() => void updatePalm()}>
                <Download size={19} />
                <span>Update to {palmUpdate}</span>
              </button>
            )}
            <div className="status">
              <span className={`dot ${boot.runner ? (boot.runner.running ? "warn" : "ok") : "bad"}`} />
              {boot.runner ? (boot.runner.running ? "Vodka is running" : `Vodka ${boot.runner.version ?? "ready"}`) : "Vodka not set up"}
            </div>
          </nav>
          <main ref={main} key={mod ?? page}>
            {mod ? (
              <Details uid={mod} onBack={() => setMod(null)} />
            ) : page === "home" ? (
              <Home />
            ) : page === "discover" ? (
              <Discover />
            ) : page === "installed" ? (
              <InstalledPage />
            ) : page === "downloads" ? (
              <Downloads />
            ) : (
              <SettingsPage />
            )}
          </main>
        </div>
      )}
      {ask && <AskDialog key={ask.review?.token ?? ask.uid} ask={ask} />}
      {updating && (
        <div className="updating" role="status">
          <img src={logo} alt="" width={84} height={84} />
          <b>Updating Palm to {palmUpdate}</b>
          <small>It restarts by itself.</small>
        </div>
      )}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`${t.bad ? "bad" : ""} ${t.leaving ? "leaving" : ""}`}>
            {t.bad ? <TriangleAlert size={17} /> : <Check size={17} />}
            <span>{t.text}</span>
            <button type="button" className="icon" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
