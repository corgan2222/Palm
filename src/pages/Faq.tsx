import { en, t } from "../i18n";

/** Questions people ask about how Palm sees their mod folders, in plain words. */
const FAQ: [question: string, answer: string][] = [
  [
    en("What are VISE and ViceHook, and why are they not mods?"),
    en("They are loaders: programs that start mods inside the game. Many mods need one of them and do nothing without it. That is why Palm shows them at the top of Your mods as foundations, with their version, updates and the mods that need them, instead of in the list of mods. Turning one off first shows which mods stop working."),
  ],
  [
    en("Which folder is loaded by whom?"),
    en("mods\\*.dll is loaded by the runner: Vodka, Shadder or LMB, which reads the mods folder beside its launcher as well as the one in bin. mods\\*.asi is loaded by ViceHook when ViceHook.dll sits in mods, and otherwise by the runner. plugins\\*.asi is loaded by VISE. scripts\\*.luau is run by VISE, through its vise-luau.asi."),
  ],
  [
    en("Why does the same file in two folders load twice?"),
    en("Each loader reads its own folder and does not know the other. A plugin in mods and in plugins is started once by the runner or ViceHook and once by VISE. Two copies running together usually crash the game or do everything twice. Palm finds this under Your folders and switches off the copy in the folder it does not belong in."),
  ],
  [
    en("I started with one loader, added the other, and now something stopped working. Why?"),
    en("The two are built to run side by side. VISE brings a small ViceHook bridge, so that mods written for ViceHook load even without it. If the real ViceHook is in mods, VISE notices it when the game starts, leaves its bridge out and works with the real one. What does go wrong is the same plugin in two folders, or a file that lies where nothing loads it, such as a plugin in plugins without VISE. Palm checks your folders all the time and shows both under Your folders, each with a button that fixes it."),
  ],
  [
    en("What does \"installed by hand\" mean, and what does Manage do?"),
    en("The file is in your runner's folders, but Palm did not put it there. Palm recognises many such files by their name and checks their contents against the releases it knows. Manage brings the mod under Palm's care: switch, backups, undo and, when the file matches a release, the version and its updates. Palm never takes a file over by itself."),
  ],
  [
    en("What do \"changed or self-built\" and \"Keep this version\" mean?"),
    en("Changed or self-built means the file differs from every release Palm knows, for example a translation or your own build. Keep this version takes a mod out of Update all: a new version shows only as a hint. Palm turns it on by itself when it finds a mod's files changed, and asks before any update, because an update would put the files from the source in their place. Palm backs them up first, so Settings, Backups can undo it."),
  ],
  [
    en("What is Change source for?"),
    en("Updates normally come from where the mod is listed. Change source lets them come from another GitHub repository, for example a fork with a translation or a fix. The mod keeps its name, notes and settings."),
  ],
  [en("What is an own mod?"), en("A mod Palm did not get from a source and cannot recognise. One click makes such a file your own mod, with a name of your choice, a note, a switch, backups and undo. Several files can be merged into one own mod. Enter a GitHub repository under Change source and it gets updates too.")],
  [
    en("What is the difference between my lists and mod sets?"),
    en("A list remembers mods you are interested in, installed or not, for example to try later. Add a mod with the list button on its tile or page, and show one list in Discover. A list never changes your game. A mod set remembers which of your installed mods are on, and choosing it switches exactly those on and the rest off."),
  ],
  [
    en("What stays as before?"),
    en("Everything Palm already did: the journal and undo for every change, a backup before any file is overwritten, the Microsoft Defender check of every download, mod sets, and copying mods between runners."),
  ],
];

export function Faq() {
  return (
    <section className="panel faq">
      <h2>{t("Questions and answers")}</h2>
      {FAQ.map(([q, a]) => (
        <details key={q}>
          <summary>{t(q)}</summary>
          <p>{t(a)}</p>
        </details>
      ))}
    </section>
  );
}
